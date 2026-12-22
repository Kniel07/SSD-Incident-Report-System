package com.fai.ssd.incident;

import com.fai.ssd.notification.EscalationMatrix;
import com.fai.ssd.notification.Notification;
import com.fai.ssd.notification.NotificationRepository;
import com.fai.ssd.notification.NotificationService;
import com.fai.ssd.notification.Trigger;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Escalation on no acknowledgment: reminds the silent group once and alerts the next group up the chain. */
@Component
@RequiredArgsConstructor
class AcknowledgmentWatch {

    private final NotificationRepository notifications;
    private final NotificationService service;
    private final EscalationMatrix escalation;
    private final IncidentEventRepository events;
    private final Clock clock;

    @Scheduled(fixedDelay = 30_000, initialDelay = 30_000)
    @Transactional
    public void remind() {
        Instant now = clock.instant();
        for (Notification late : notifications.findByAcknowledgedAtIsNullAndRemindedFalseAndAckDueAtBefore(now)) {
            late.setReminded(true);
            Set<EscalationMatrix.Group> targets = new LinkedHashSet<>();
            escalation.find(late.getGroupCode()).ifPresent(targets::add);
            escalation.above(late.getGroupCode()).ifPresent(targets::add);
            service.raise(late.getIncident(), late.getSeverity(), Trigger.NO_ACKNOWLEDGMENT, targets);

            IncidentEvent event = new IncidentEvent();
            event.setIncidentId(late.getIncident().getId());
            event.setType(EventType.NO_ACKNOWLEDGMENT);
            event.setAt(now);
            event.setActorName("System");
            event.setToValue(String.join(", ", targets.stream().map(EscalationMatrix.Group::name).toList()));
            events.save(event);
        }
    }
}
