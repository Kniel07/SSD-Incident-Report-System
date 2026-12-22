package com.fai.ssd.incident;

import com.fai.ssd.attachment.Attachment;
import com.fai.ssd.attachment.AttachmentRepository;
import com.fai.ssd.common.ApiException;
import com.fai.ssd.config.AppProperties;
import com.fai.ssd.notification.EscalationMatrix;
import com.fai.ssd.notification.NotificationRepository;
import com.fai.ssd.user.CurrentUser;
import com.fai.ssd.user.Role;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read side. Decides what each role may see of a record. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class IncidentQueries {

    private static final Duration DUPLICATE_WINDOW = Duration.ofHours(2);
    private static final int MAX_PAGE = 100;
    /** What a guard sees of the history of their own report. */
    private static final Set<EventType> GUARD_EVENTS = Set.of(EventType.SUBMITTED, EventType.CLARIFICATION_REQUESTED,
            EventType.CLARIFICATION_ANSWERED, EventType.APPROVED, EventType.STATUS_UPDATED, EventType.CLOSED,
            EventType.REOPENED, EventType.MARKED_DUPLICATE);

    private final IncidentRepository incidents;
    private final IncidentEventRepository events;
    private final AttachmentRepository attachments;
    private final NotificationRepository notifications;
    private final EscalationMatrix escalation;
    private final ReviewMarks reviews;
    private final AppProperties properties;
    private final Clock clock;

    /** Filters of the incident database screen; every part is optional. */
    public record Filter(String q, Long categoryId, Severity severity, IncidentStatus status, Long zoneId,
                         LocalDate from, LocalDate to, Boolean overdue) {}

    IncidentViews.PageView search(Filter filter, int page, int size) {
        int limit = Math.clamp(size, 1, MAX_PAGE);
        var sort = Sort.by(Sort.Direction.DESC, "occurredAt", "id");
        var result = incidents.findAll(matching(filter), PageRequest.of(Math.max(page, 0), limit, sort));
        return new IncidentViews.PageView(summaries(result.getContent()), result.getTotalElements(), result.getNumber(), limit);
    }

    List<IncidentViews.Summary> queue() {
        return summaries(incidents.findByRecordStatusInOrderBySubmittedAtAsc(
                List.of(RecordStatus.REPORTED, RecordStatus.PENDING_CLARIFICATION)));
    }

    List<IncidentViews.Summary> submittedBy(CurrentUser user) {
        return summaries(incidents.findTop100BySubmittedByIdOrderBySubmittedAtDesc(user.id()));
    }

    /** "Not found" rather than "forbidden", so nobody can probe which ICNs exist. */
    Incident visible(String icn, CurrentUser user) {
        return incidents.findByIcn(icn)
                .filter(i -> user.caseAccess()
                        || user.role() == Role.GUARD && i.getSubmittedBy().getId().equals(user.id()))
                .orElseThrow(() -> ApiException.notFound("The incident"));
    }

    IncidentViews.Detail detail(String icn, CurrentUser user) {
        Incident i = visible(icn, user);
        boolean full = user.caseAccess();
        Map<Long, List<IncidentViews.File>> files = attachments.findByIncidentIdOrderByIdAsc(i.getId()).stream()
                .collect(Collectors.groupingBy(Attachment::getEventId,
                        Collectors.mapping(IncidentViews.File::of, Collectors.toList())));
        List<IncidentViews.Event> history = events.findByIncidentIdOrderByIdAsc(i.getId()).stream()
                .filter(e -> full || GUARD_EVENTS.contains(e.getType()))
                .map(e -> new IncidentViews.Event(e.getId(), e.getType(), e.getAt(), e.getActorName(), e.getShift(),
                        e.getField(), e.getFromValue(), e.getToValue(),
                        full || e.getType() != EventType.APPROVED ? e.getNote() : null,
                        files.getOrDefault(e.getId(), List.of())))
                .toList();
        Map<String, String> groupNames = escalation.groups().stream()
                .collect(Collectors.toMap(EscalationMatrix.Group::code, EscalationMatrix.Group::name));
        List<IncidentViews.Alert> alerts = !full ? List.of()
                : notifications.findByIncidentIdOrderByIdAsc(i.getId()).stream()
                .map(n -> IncidentViews.Alert.of(n, groupNames.get(n.getGroupCode()))).toList();
        List<IncidentViews.Summary> similar = full && i.getRecordStatus().awaitsReview()
                ? summaries(incidents.findPossibleDuplicates(i.getId(), i.getCategory().getId(), i.getZone().getId(),
                i.getOccurredAt().minus(DUPLICATE_WINDOW), i.getOccurredAt().plus(DUPLICATE_WINDOW)))
                : List.of();

        return new IncidentViews.Detail(IncidentViews.Summary.of(i, today()), i.getSubcategory(),
                i.getGuardCode(), i.getEmployer(), i.getCallerName(), i.getCallerDepartment(),
                i.isOccurredApproximate(), i.getZone().getId(), i.getLatitude(), i.getLongitude(),
                i.getLocationConfidence(), i.getLocationSource(), i.getDescription(), i.getSuspect(), i.getVictim(),
                i.getWitness(), i.getResponders(), i.getActionTaken(), i.getLateEntryReason(), i.getReferralAgency(),
                i.getReferralReference(), i.getActionOwner(), i.getApprovedAt(), i.getApprovalShift(),
                full ? i.getReviewerRemarks() : null, full ? i.getSignificant() : null, i.getClarificationRequest(), i.getDuplicateOfIcn(),
                i.getClosedAt(), i.getClosureBasis(), full && reviews.of(user.id()).contains(i.getId()),
                history, alerts, similar);
    }

    Attachment attachment(String icn, Long attachmentId, CurrentUser user) {
        Incident i = visible(icn, user);
        return attachments.findById(attachmentId).filter(a -> a.getIncidentId().equals(i.getId()))
                .orElseThrow(() -> ApiException.notFound("The attachment"));
    }

    private Specification<Incident> matching(Filter f) {
        return (root, query, cb) -> {
            List<Predicate> all = new ArrayList<>();
            all.add(root.get("recordStatus").in(RecordStatus.VERIFIED, RecordStatus.CLOSED));
            if (f.q() != null && !f.q().isBlank()) {
                String like = "%" + f.q().trim().toLowerCase().replaceAll("([\\\\%_])", "\\\\$1") + "%";
                all.add(cb.or(List.of("icn", "locationText", "description", "dutyGuardName", "referralReference").stream()
                        .map(field -> cb.like(cb.lower(root.get(field)), like, '\\')).toArray(Predicate[]::new)));
            }
            if (f.categoryId() != null) {
                all.add(cb.equal(root.get("category").get("id"), f.categoryId()));
            }
            if (f.severity() != null) {
                all.add(cb.equal(root.get("severity"), f.severity()));
            }
            if (f.status() != null) {
                all.add(cb.equal(root.get("status"), f.status()));
            }
            if (f.zoneId() != null) {
                all.add(cb.equal(root.get("zone").get("id"), f.zoneId()));
            }
            if (f.from() != null) {
                all.add(cb.greaterThanOrEqualTo(root.get("occurredAt"),
                        f.from().atStartOfDay(properties.zoneId()).toInstant()));
            }
            if (f.to() != null) {
                all.add(cb.lessThan(root.get("occurredAt"),
                        f.to().plusDays(1).atStartOfDay(properties.zoneId()).toInstant()));
            }
            if (Boolean.TRUE.equals(f.overdue())) {
                all.add(cb.lessThan(root.get("dueDate"), today()));
                all.add(root.get("status").in(IncidentStatus.OPEN, IncidentStatus.PENDING));
                all.add(cb.equal(root.get("recordStatus"), RecordStatus.VERIFIED));
            }
            return cb.and(all.toArray(Predicate[]::new));
        };
    }

    private List<IncidentViews.Summary> summaries(List<Incident> list) {
        LocalDate today = today();
        return list.stream().map(i -> IncidentViews.Summary.of(i, today)).toList();
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }
}
