package com.fai.ssd.report;

import com.fai.ssd.incident.Incident;
import com.fai.ssd.incident.IncidentRepository;
import com.fai.ssd.incident.IncidentStatus;
import com.fai.ssd.incident.RecordStatus;
import com.fai.ssd.incident.Severity;
import com.fai.ssd.incident.Shift;
import com.fai.ssd.user.CurrentUser;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Dashboard figures and the printable summary. Never returns names, narratives or exact locations. */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
class ReportController {

    private final IncidentRepository incidents;
    private final AccessLog accessLog;
    private final Clock clock;

    record CategoryRow(String name, String icon, Map<Severity, Long> bySeverity, long total) {}

    record ReviewTime(Severity severity, Shift shift, long reports, long medianSeconds) {}

    record Row(String icn, Instant occurredAt, String category, String zone, Severity severity, IncidentStatus status,
               boolean closed, boolean overdue) {}

    record Dashboard(LocalDate from, LocalDate to, Instant generatedAt, long verified, long awaitingReview, long open,
                     long pending, long turnedOver, long resolved, long closed, long overdue, Long medianReviewSeconds,
                     Map<Severity, Long> bySeverity, List<CategoryRow> byCategory, Map<String, Long> byZone,
                     List<ReviewTime> reviewTimes, List<Row> rows) {}

    @GetMapping("/dashboard")
    @PreAuthorize("hasAnyRole('COMCEN','SSD','MANAGEMENT','AUDITOR')")
    Dashboard dashboard(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                        @RequestParam(required = false) Severity severity,
                        @AuthenticationPrincipal CurrentUser user) {
        LocalDate today = LocalDate.now(clock);
        List<Incident> list = incidents.findByRecordStatusInAndOccurredAtBetweenOrderByOccurredAtDesc(
                        List.of(RecordStatus.VERIFIED, RecordStatus.CLOSED),
                        from.atStartOfDay(clock.getZone()).toInstant(),
                        to.plusDays(1).atStartOfDay(clock.getZone()).toInstant().minusMillis(1)).stream()
                .filter(i -> severity == null || i.getSeverity() == severity).toList();

        Map<IncidentStatus, Long> status = count(list, Incident::getStatus);
        Map<String, Long> zones = count(list, i -> i.getZone().getName()).entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (a, b) -> a, java.util.LinkedHashMap::new));

        List<CategoryRow> categories = list.stream().collect(Collectors.groupingBy(i -> i.getCategory().getName()))
                .entrySet().stream()
                .map(e -> new CategoryRow(e.getKey(), e.getValue().getFirst().getCategory().getIcon(),
                        severities(e.getValue()), e.getValue().size()))
                .sorted(Comparator.comparingLong(CategoryRow::total).reversed().thenComparing(CategoryRow::name)).toList();

        List<ReviewTime> times = list.stream()
                .collect(Collectors.groupingBy(i -> List.of(i.getSeverity(), i.getApprovalShift())))
                .values().stream()
                .map(g -> new ReviewTime(g.getFirst().getSeverity(), g.getFirst().getApprovalShift(), g.size(), medianReview(g)))
                .sorted(Comparator.comparing(ReviewTime::severity).reversed().thenComparing(ReviewTime::shift)).toList();

        List<Row> rows = list.stream().map(i -> new Row(i.getIcn(), i.getOccurredAt(), i.getCategory().getName(),
                i.getZone().getName(), i.getSeverity(), i.getStatus(), i.getRecordStatus() == RecordStatus.CLOSED,
                i.isOverdue(today))).toList();

        return new Dashboard(from, to, clock.instant(), list.size(),
                incidents.countByRecordStatusIn(List.of(RecordStatus.REPORTED, RecordStatus.PENDING_CLARIFICATION)),
                status.getOrDefault(IncidentStatus.OPEN, 0L), status.getOrDefault(IncidentStatus.PENDING, 0L),
                status.getOrDefault(IncidentStatus.TURNED_OVER_BARANGAY, 0L)
                        + status.getOrDefault(IncidentStatus.TURNED_OVER_PNP, 0L),
                status.getOrDefault(IncidentStatus.RESOLVED, 0L),
                rows.stream().filter(Row::closed).count(), rows.stream().filter(Row::overdue).count(),
                list.isEmpty() ? null : medianReview(list), severities(list), categories, zones, times, rows);
    }

    @GetMapping("/audit/access-log")
    @PreAuthorize("hasAnyRole('AUDITOR','ADMIN')")
    List<AccessLog.Entry> accessLog(@RequestParam(defaultValue = "") String q) {
        return accessLog.latest(q, 300);
    }

    private static <K> Map<K, Long> count(List<Incident> list, Function<Incident, K> key) {
        return list.stream().collect(Collectors.groupingBy(key, Collectors.counting()));
    }

    private static Map<Severity, Long> severities(List<Incident> list) {
        Map<Severity, Long> result = new EnumMap<>(Severity.class);
        for (Severity s : Severity.values()) {
            result.put(s, list.stream().filter(i -> i.getSeverity() == s).count());
        }
        return result;
    }

    private static long medianReview(List<Incident> list) {
        long[] seconds = list.stream()
                .mapToLong(i -> Duration.between(i.getSubmittedAt(), i.getApprovedAt()).toSeconds()).sorted().toArray();
        int middle = seconds.length / 2;
        return seconds.length % 2 == 1 ? seconds[middle] : (seconds[middle - 1] + seconds[middle]) / 2;
    }
}
