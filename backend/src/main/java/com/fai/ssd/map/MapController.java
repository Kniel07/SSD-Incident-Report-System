package com.fai.ssd.map;

import com.fai.ssd.common.ApiException;
import com.fai.ssd.config.AppProperties;
import com.fai.ssd.incident.Incident;
import com.fai.ssd.incident.IncidentRepository;
import com.fai.ssd.incident.IncidentStatus;
import com.fai.ssd.incident.LocationConfidence;
import com.fai.ssd.incident.RecordStatus;
import com.fai.ssd.incident.ReviewMarks;
import com.fai.ssd.incident.Severity;
import com.fai.ssd.user.CurrentUser;
import com.fai.ssd.user.Role;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Incident markers for the interactive map. Only case readers receive exact positions and reference numbers. Everyone
 * else gets district-level markers dated to the day, so the map cannot reveal a sensitive location or case.
 */
@RestController
@RequestMapping("/api/map")
@RequiredArgsConstructor
class MapController {

    private final IncidentRepository incidents;
    private final ReviewMarks reviews;
    private final AppProperties properties;
    private final Clock clock;

    record Marker(String key, String icn, Long categoryId, Severity severity, IncidentStatus status, boolean verified,
                  boolean closed, Long zoneId, String place, double latitude, double longitude, boolean exact,
                  Instant occurredAt, boolean reviewed) {}

    record MapData(boolean generalized, List<Marker> markers) {}

    @GetMapping("/incidents")
    @PreAuthorize("hasAnyRole('COMCEN','SSD','MANAGEMENT','AUDITOR')")
    MapData markers(@RequestParam(defaultValue = "90") int days, @AuthenticationPrincipal CurrentUser user) {
        if (!properties.map().enabled()) {
            throw ApiException.notFound("The incident map");
        }
        boolean caseTeam = user.role() == Role.COMCEN || user.role() == Role.SSD;
        Set<RecordStatus> visible = EnumSet.of(RecordStatus.VERIFIED, RecordStatus.CLOSED);
        if (caseTeam) {
            visible.add(RecordStatus.REPORTED);
            visible.add(RecordStatus.PENDING_CLARIFICATION);
        }
        Instant now = clock.instant();
        Instant from = now.minus(Duration.ofDays(Math.clamp(days, 1, 3650)));
        List<Incident> found = incidents.findByRecordStatusInAndOccurredAtBetweenOrderByOccurredAtDesc(
                visible, from, now.plus(Duration.ofHours(1)));

        Set<Long> reviewed = user.caseAccess() ? reviews.of(user.id()) : Set.of();
        List<Marker> markers = new ArrayList<>();
        for (Incident i : found) {
            markers.add(user.caseAccess() ? precise(i, reviewed.contains(i.getId())) : generalized(i, markers.size()));
        }
        return new MapData(!user.caseAccess(), markers);
    }

    private static Marker precise(Incident i, boolean reviewed) {
        boolean pinned = i.getLatitude() != null;
        return new Marker(i.getIcn(), i.getIcn(), i.getCategory().getId(), i.getSeverity(), i.getStatus(),
                !i.getRecordStatus().awaitsReview(), i.getRecordStatus() == RecordStatus.CLOSED, i.getZone().getId(),
                i.getLocationText(), pinned ? i.getLatitude() : i.getZone().getLatitude(),
                pinned ? i.getLongitude() : i.getZone().getLongitude(),
                i.getLocationConfidence() == LocationConfidence.EXACT, i.getOccurredAt(), reviewed);
    }

    private Marker generalized(Incident i, int index) {
        Instant day = i.getOccurredAt().atZone(properties.zoneId()).truncatedTo(ChronoUnit.DAYS).toInstant();
        return new Marker("district-" + index, null, i.getCategory().getId(), i.getSeverity(), i.getStatus(), true,
                i.getRecordStatus() == RecordStatus.CLOSED, i.getZone().getId(), null, i.getZone().getLatitude(),
                i.getZone().getLongitude(), false, day, false);
    }
}
