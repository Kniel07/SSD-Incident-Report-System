package com.fai.ssd.notification;

import com.fai.ssd.incident.Severity;
import com.fai.ssd.user.CurrentUser;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
class NotificationController {

    private final NotificationRepository notifications;
    private final NotificationService service;

    record InboxItem(Long id, String icn, String category, String icon, String color, String zone, Severity severity,
                     Trigger trigger, Instant createdAt, Instant ackDueAt, Instant acknowledgedAt, String acknowledgedBy) {}

    /** Alerts addressed to the signed-in user's role group. */
    @GetMapping
    List<InboxItem> inbox(@AuthenticationPrincipal CurrentUser user) {
        if (user.notificationGroup() == null) {
            return List.of();
        }
        return notifications.findTop100ByGroupCodeOrderByIdDesc(user.notificationGroup()).stream()
                .map(n -> new InboxItem(n.getId(), n.getIncident().getIcn(), n.getIncident().getCategory().getName(),
                        n.getIncident().getCategory().getIcon(), n.getIncident().getCategory().getColor(),
                        n.getIncident().getZone().getName(), n.getSeverity(), n.getTrigger(), n.getCreatedAt(),
                        n.getAckDueAt(), n.getAcknowledgedAt(), n.getAcknowledgedBy()))
                .toList();
    }

    @PostMapping("/{id}/acknowledge")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void acknowledge(@PathVariable Long id, @AuthenticationPrincipal CurrentUser user) {
        service.acknowledge(id, user);
    }
}
