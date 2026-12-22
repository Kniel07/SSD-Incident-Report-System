package com.fai.ssd.incident;

import com.fai.ssd.attachment.AttachmentService;
import com.fai.ssd.common.ApiException;
import com.fai.ssd.config.AppProperties;
import com.fai.ssd.notification.EscalationMatrix;
import com.fai.ssd.notification.NotificationService;
import com.fai.ssd.notification.Trigger;
import com.fai.ssd.reference.GuardCode;
import com.fai.ssd.reference.GuardCodeRepository;
import com.fai.ssd.reference.Category;
import com.fai.ssd.reference.CategoryRepository;
import com.fai.ssd.reference.Subcategory;
import com.fai.ssd.reference.Zone;
import com.fai.ssd.reference.ZoneRepository;
import com.fai.ssd.user.CurrentUser;
import com.fai.ssd.user.Role;
import com.fai.ssd.user.UserRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Consumer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** Every state change of an incident. Each method writes exactly one audit event per change it makes. */
@Slf4j
@Service
@RequiredArgsConstructor
public class IncidentService {

    private static final Duration CLOCK_TOLERANCE = Duration.ofMinutes(5);

    private final IncidentRepository incidents;
    private final IncidentEventRepository events;
    private final CategoryRepository categories;
    private final ZoneRepository zones;
    private final GuardCodeRepository guardCodes;
    private final UserRepository users;
    private final AttachmentService attachments;
    private final NotificationService notifications;
    private final EscalationMatrix escalation;
    private final IcnGenerator icns;
    private final AppProperties properties;
    private final Clock clock;

    // ---------------------------------------------------------------- intake

    @Transactional
    IncidentViews.Receipt submit(IncidentRequests.Submission s, List<MultipartFile> files, CurrentUser user) {
        Optional<Incident> earlier = incidents.findBySubmissionKey(s.submissionKey());
        if (earlier.isPresent()) {
            if (!earlier.get().getSubmittedBy().getId().equals(user.id())) {
                throw ApiException.conflict("This submission was already used.");
            }
            return new IncidentViews.Receipt(earlier.get().getIcn(), earlier.get().getSubmittedAt());
        }
        boolean hotline = s.channel() == Channel.COMCEN_HOTLINE;
        if (hotline != (user.role() == Role.COMCEN)) {
            throw ApiException.forbidden("Hotline reports are encoded by ComCen; field reports by authorized guards.");
        }
        if (hotline && blank(s.callerName())) {
            throw ApiException.badRequest("Enter the hotline caller's name.");
        }
        Instant now = clock.instant();
        requireNotFuture(s.occurredAt(), now);
        boolean pinned = s.latitude() != null && s.longitude() != null;
        if (!pinned && s.locationConfidence() != LocationConfidence.DISTRICT_ONLY) {
            throw ApiException.badRequest("Place a pin on the map, or mark the location as district only.");
        }
        List<MultipartFile> checked = attachments.validate(files);
        Category category = activeCategory(s.categoryId());

        Incident i = new Incident();
        i.setIcn(icns.next());
        i.setSubmissionKey(s.submissionKey());
        i.setRecordStatus(RecordStatus.REPORTED);
        i.setStatus(s.status());
        i.setChannel(s.channel());
        i.setCategory(category);
        i.setSubcategory(validSubcategory(category, s.subcategory()));
        i.setGuardCode(activeGuardCode(s.guardCodeId()));
        i.setDutyGuardName(s.dutyGuardName().trim());
        // A guard's agency comes from the account and cannot be changed on the form.
        i.setEmployer(hotline ? emptyToNull(s.employer()) : user.employer());
        i.setCallerName(hotline ? s.callerName().trim() : null);
        i.setCallerDepartment(hotline ? emptyToNull(s.callerDepartment()) : null);
        i.setOccurredAt(s.occurredAt());
        i.setOccurredApproximate(s.occurredApproximate());
        i.setZone(activeZone(s.zoneId()));
        i.setLocationText(s.locationText().trim());
        i.setLatitude(pinned ? s.latitude() : null);
        i.setLongitude(pinned ? s.longitude() : null);
        i.setLocationConfidence(pinned ? s.locationConfidence() : LocationConfidence.DISTRICT_ONLY);
        i.setLocationSource(pinned ? s.locationSource() : LocationSource.DISTRICT);
        i.setDescription(s.description().trim());
        i.setSuspect(orNotKnown(s.suspect()));
        i.setVictim(orNotKnown(s.victim()));
        i.setWitness(orNotKnown(s.witness()));
        i.setResponders(orNotKnown(s.responders()));
        i.setActionTaken(s.actionTaken().trim());
        i.setLateEntryReason(emptyToNull(s.lateEntryReason()));
        i.setSubmittedAt(now);
        i.setSubmittedBy(users.getReferenceById(user.id()));
        i.setUpdatedAt(now);
        incidents.save(i);

        IncidentEvent event = log(i, EventType.SUBMITTED, user, e -> {
            e.setToValue(s.status().name());
            e.setNote(i.getLateEntryReason() == null ? null : "Late entry: " + i.getLateEntryReason());
        });
        attachments.store(checked, i.getIcn(), i.getId(), event.getId(), user.displayName());
        return new IncidentViews.Receipt(i.getIcn(), now);
    }

    // ---------------------------------------------------------------- ComCen review

    /** High and critical events alert the call tree at once, without waiting for verification. */
    @Transactional
    void alertImmediately(String icn, Severity severity, CurrentUser user) {
        Incident i = awaitingReview(icn);
        if (severity != Severity.HIGH && severity != Severity.CRITICAL) {
            throw ApiException.badRequest("Immediate alerts are for high and critical events.");
        }
        log(i, EventType.IMMEDIATE_ALERT, user, e -> e.setToValue(severity.name()));
        notifications.raise(i, severity, Trigger.IMMEDIATE_ALERT, escalation.groupsFor(severity));
    }

    /** One transaction commits the official record, its approval timestamp and the queued alerts. */
    @Transactional
    void approve(String icn, IncidentRequests.Approval approval, CurrentUser user) {
        Incident i = awaitingReview(icn);
        applyChanges(i, new IncidentRequests.Correction(null, approval.subcategory(), null, approval.zoneId(), null,
                approval.latitude(), approval.longitude(), null, null, null, null, null, null,
                approval.significant(), "Completed by ComCen at verification"), Boolean.TRUE.equals(approval.pinApproximate()), user);
        Instant now = clock.instant();
        i.setRecordStatus(RecordStatus.VERIFIED);
        i.setSeverity(approval.severity());
        i.setApprovedAt(now);
        i.setApprovalShift(Shift.at(now, properties));
        i.setReviewerRemarks(emptyToNull(approval.remarks()));
        log(i, EventType.APPROVED, user, e -> {
            e.setToValue(approval.severity().name());
            e.setNote(i.getReviewerRemarks());
        });
        notifications.raise(i, approval.severity(), Trigger.APPROVAL, escalation.groupsFor(approval.severity()));
        log.info("{} verified as {}", icn, approval.severity());
    }

    @Transactional
    void requestClarification(String icn, String question, CurrentUser user) {
        Incident i = awaitingReview(icn);
        i.setRecordStatus(RecordStatus.PENDING_CLARIFICATION);
        i.setClarificationRequest(question.trim());
        log(i, EventType.CLARIFICATION_REQUESTED, user, e -> e.setNote(question.trim()));
    }

    @Transactional
    void answerClarification(String icn, String answer, List<MultipartFile> files, CurrentUser user) {
        Incident i = lock(icn);
        boolean own = i.getSubmittedBy().getId().equals(user.id());
        if (!own && user.role() != Role.COMCEN) {
            throw ApiException.notFound("The incident");
        }
        if (i.getRecordStatus() != RecordStatus.PENDING_CLARIFICATION) {
            throw ApiException.conflict("This report is not waiting for clarification.");
        }
        List<MultipartFile> checked = attachments.validate(files);
        i.setRecordStatus(RecordStatus.REPORTED);
        IncidentEvent event = log(i, EventType.CLARIFICATION_ANSWERED, user, e -> e.setNote(answer.trim()));
        attachments.store(checked, icn, i.getId(), event.getId(), user.displayName());
    }

    @Transactional
    void markDuplicate(String icn, IncidentRequests.Duplicate request, CurrentUser user) {
        Incident i = awaitingReview(icn);
        String originalIcn = request.originalIcn().trim().toUpperCase();
        Incident original = incidents.findByIcn(originalIcn).orElseThrow(() -> ApiException.notFound(originalIcn));
        if (original.getId().equals(i.getId()) || original.getRecordStatus() == RecordStatus.DUPLICATE) {
            throw ApiException.badRequest("Link to the original report, not to itself or to another duplicate.");
        }
        i.setRecordStatus(RecordStatus.DUPLICATE);
        i.setDuplicateOfIcn(originalIcn);
        log(i, EventType.MARKED_DUPLICATE, user, e -> {
            e.setToValue(originalIcn);
            e.setNote(emptyToNull(request.remarks()));
        });
    }

    // ---------------------------------------------------------------- case management

    @Transactional
    void updateStatus(String icn, IncidentRequests.StatusUpdate update, List<MultipartFile> files, CurrentUser user) {
        Incident i = verified(icn);
        List<MultipartFile> evidence = attachments.requireEvidence(files);
        String before = i.getStatus().name();
        i.setStatus(update.status());
        if (update.status() == IncidentStatus.TURNED_OVER_BARANGAY || update.status() == IncidentStatus.TURNED_OVER_PNP) {
            i.setReferralAgency(emptyToNull(update.referralAgency()));
            i.setReferralReference(emptyToNull(update.referralReference()));
        }
        IncidentEvent event = log(i, EventType.STATUS_UPDATED, user, e -> {
            e.setFromValue(before);
            e.setToValue(update.status().name());
            e.setNote(update.notes().trim());
        });
        attachments.store(evidence, icn, i.getId(), event.getId(), user.displayName());
    }

    /** Alerts only the groups that the earlier severity did not reach. */
    @Transactional
    void reviseSeverity(String icn, IncidentRequests.SeverityRevision revision, CurrentUser user) {
        Incident i = verified(icn);
        Severity before = i.getSeverity();
        if (before == revision.severity()) {
            throw ApiException.badRequest("The severity is already " + before + ".");
        }
        i.setSeverity(revision.severity());
        log(i, EventType.SEVERITY_REVISED, user, e -> {
            e.setFromValue(before.name());
            e.setToValue(revision.severity().name());
            e.setNote(revision.reason().trim());
        });
        var alreadyAlerted = escalation.groupsFor(before);
        var added = escalation.groupsFor(revision.severity()).stream().filter(g -> !alreadyAlerted.contains(g)).toList();
        if (!added.isEmpty()) {
            notifications.raise(i, revision.severity(), Trigger.SEVERITY_REVISION, added);
        }
    }

    @Transactional
    void correct(String icn, IncidentRequests.Correction c, CurrentUser user) {
        Incident i = lock(icn);
        if (i.getRecordStatus() == RecordStatus.CLOSED || i.getRecordStatus() == RecordStatus.DUPLICATE) {
            throw ApiException.conflict("Reopen the record before correcting it.");
        }
        if (applyChanges(i, c, false, user) == 0) {
            throw ApiException.badRequest("Nothing was changed.");
        }
    }

    /** Applies the given fields, logs one event per real change with the old value, and returns their number. */
    private int applyChanges(Incident i, IncidentRequests.Correction c, boolean pinApproximate, CurrentUser user) {
        var change = new Object() {
            int count;

            void apply(String field, String from, String to, Runnable assign) {
                if (to == null || to.isBlank() || Objects.equals(from, to)) {
                    return;
                }
                assign.run();
                count++;
                log(i, EventType.CORRECTED, user, e -> {
                    e.setField(field);
                    e.setFromValue(from);
                    e.setToValue(to);
                    e.setNote(c.reason().trim());
                });
            }
        };
        if (c.categoryId() != null && !c.categoryId().equals(i.getCategory().getId())) {
            Category category = activeCategory(c.categoryId());
            change.apply("Category", i.getCategory().getName(), category.getName(), () -> {
                i.setCategory(category);
                i.setSubcategory(null);
            });
        }
        change.apply("Subcategory", i.getSubcategory(), validSubcategory(i.getCategory(), c.subcategory()),
                () -> i.setSubcategory(c.subcategory()));
        if (c.occurredAt() != null) {
            requireNotFuture(c.occurredAt(), clock.instant());
            change.apply("Incident time", i.getOccurredAt().toString(), c.occurredAt().toString(),
                    () -> i.setOccurredAt(c.occurredAt()));
        }
        if (c.zoneId() != null && !c.zoneId().equals(i.getZone().getId())) {
            Zone zone = activeZone(c.zoneId());
            change.apply("District", i.getZone().getName(), zone.getName(), () -> i.setZone(zone));
        }
        change.apply("Location", i.getLocationText(), c.locationText(), () -> i.setLocationText(c.locationText()));
        if (c.latitude() != null && c.longitude() != null) {
            change.apply("Map pin", point(i.getLatitude(), i.getLongitude()), point(c.latitude(), c.longitude()), () -> {
                i.setLatitude(c.latitude());
                i.setLongitude(c.longitude());
                i.setLocationConfidence(pinApproximate ? LocationConfidence.APPROXIMATE : LocationConfidence.EXACT);
                i.setLocationSource(LocationSource.MAP_PIN);
            });
        }
        change.apply("Description", i.getDescription(), c.description(), () -> i.setDescription(c.description()));
        change.apply("Suspect", i.getSuspect(), c.suspect(), () -> i.setSuspect(c.suspect()));
        change.apply("Victim", i.getVictim(), c.victim(), () -> i.setVictim(c.victim()));
        change.apply("Witness", i.getWitness(), c.witness(), () -> i.setWitness(c.witness()));
        change.apply("Responders", i.getResponders(), c.responders(), () -> i.setResponders(c.responders()));
        change.apply("Action taken", i.getActionTaken(), c.actionTaken(), () -> i.setActionTaken(c.actionTaken()));
        if (c.significant() != null) {
            change.apply("Significant", yesNo(i.getSignificant()), yesNo(c.significant()), () -> i.setSignificant(c.significant()));
        }
        return change.count;
    }

    private static String yesNo(Boolean value) {
        return value == null ? null : value ? "Yes" : "No";
    }

    @Transactional
    void setFollowUp(String icn, IncidentRequests.FollowUp followUp, CurrentUser user) {
        Incident i = verified(icn);
        String before = i.getActionOwner() == null ? null : i.getActionOwner() + ", due " + i.getDueDate();
        i.setActionOwner(followUp.actionOwner().trim());
        i.setDueDate(followUp.dueDate());
        log(i, EventType.FOLLOW_UP_SET, user, e -> {
            e.setFromValue(before);
            e.setToValue(i.getActionOwner() + ", due " + i.getDueDate());
        });
    }

    @Transactional
    void addNote(String icn, String text, List<MultipartFile> files, CurrentUser user) {
        Incident i = lock(icn);
        List<MultipartFile> checked = attachments.validate(files);
        IncidentEvent event = log(i, EventType.NOTE_ADDED, user, e -> e.setNote(text.trim()));
        attachments.store(checked, icn, i.getId(), event.getId(), user.displayName());
    }

    @Transactional
    void close(String icn, String basis, List<MultipartFile> files, CurrentUser user) {
        Incident i = verified(icn);
        if (!i.getStatus().isFinished()) {
            throw ApiException.conflict("Resolve or turn over the incident before closing it.");
        }
        List<MultipartFile> evidence = attachments.requireEvidence(files);
        i.setRecordStatus(RecordStatus.CLOSED);
        i.setClosedAt(clock.instant());
        i.setClosureBasis(basis.trim());
        IncidentEvent event = log(i, EventType.CLOSED, user, e -> e.setNote(basis.trim()));
        attachments.store(evidence, icn, i.getId(), event.getId(), user.displayName());
    }

    @Transactional
    void reopen(String icn, String reason, CurrentUser user) {
        Incident i = lock(icn);
        if (i.getRecordStatus() != RecordStatus.CLOSED) {
            throw ApiException.conflict("Only closed records can be reopened.");
        }
        String before = i.getStatus().name();
        i.setRecordStatus(RecordStatus.VERIFIED);
        i.setStatus(IncidentStatus.OPEN);
        i.setClosedAt(null);
        i.setClosureBasis(null);
        log(i, EventType.REOPENED, user, e -> {
            e.setFromValue(before);
            e.setToValue(IncidentStatus.OPEN.name());
            e.setNote(reason.trim());
        });
    }

    // ---------------------------------------------------------------- helpers

    private Incident lock(String icn) {
        return incidents.lockByIcn(icn).orElseThrow(() -> ApiException.notFound("The incident"));
    }

    private Incident awaitingReview(String icn) {
        Incident i = lock(icn);
        if (!i.getRecordStatus().awaitsReview()) {
            throw ApiException.conflict("Another operator has already processed this report.");
        }
        return i;
    }

    private Incident verified(String icn) {
        Incident i = lock(icn);
        if (i.getRecordStatus() != RecordStatus.VERIFIED) {
            throw ApiException.conflict(i.getRecordStatus() == RecordStatus.CLOSED
                    ? "This record is closed. Reopen it first." : "ComCen must verify this report first.");
        }
        return i;
    }

    private IncidentEvent log(Incident i, EventType type, CurrentUser user, Consumer<IncidentEvent> details) {
        Instant now = clock.instant();
        i.setUpdatedAt(now);
        IncidentEvent event = new IncidentEvent();
        event.setIncidentId(i.getId());
        event.setType(type);
        event.setAt(now);
        event.setActorId(user.id());
        event.setActorName(user.displayName());
        event.setShift(user.role() == Role.COMCEN ? Shift.at(now, properties) : null);
        details.accept(event);
        return events.save(event);
    }

    private Category activeCategory(Long id) {
        return categories.findById(id).filter(Category::isActive)
                .orElseThrow(() -> ApiException.badRequest("Choose a category from the list."));
    }

    private String activeGuardCode(Long id) {
        return guardCodes.findById(id).filter(GuardCode::isActive).map(GuardCode::getName)
                .orElseThrow(() -> ApiException.badRequest("Choose a code name from the list."));
    }

    private Zone activeZone(Long id) {
        return zones.findById(id).filter(Zone::isActive)
                .orElseThrow(() -> ApiException.badRequest("Choose a location from the list."));
    }

    private static String validSubcategory(Category category, String name) {
        if (blank(name)) {
            return null;
        }
        return category.getSubcategories().stream().filter(Subcategory::isActive).map(Subcategory::getName)
                .filter(name::equals).findFirst()
                .orElseThrow(() -> ApiException.badRequest("Choose a subcategory that belongs to the category."));
    }

    private static void requireNotFuture(Instant occurredAt, Instant now) {
        if (occurredAt.isAfter(now.plus(CLOCK_TOLERANCE))) {
            throw ApiException.badRequest("The incident time cannot be in the future.");
        }
    }

    private static String point(Double latitude, Double longitude) {
        return latitude == null ? null : "%.5f, %.5f".formatted(latitude, longitude);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static String emptyToNull(String value) {
        return blank(value) ? null : value.trim();
    }

    /** Unknown facts are recorded as such, never guessed or left blank. */
    private static String orNotKnown(String value) {
        return blank(value) ? "Not known" : value.trim();
    }
}
