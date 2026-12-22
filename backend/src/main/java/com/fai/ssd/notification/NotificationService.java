package com.fai.ssd.notification;

import com.fai.ssd.common.ApiException;
import com.fai.ssd.config.AppProperties;
import com.fai.ssd.incident.Incident;
import com.fai.ssd.incident.Severity;
import com.fai.ssd.user.CurrentUser;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Queues alerts in the same transaction as the decision that caused them. An approval therefore never commits without
 * its alerts, and an alert never leaves for an approval that rolled back.
 */
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notifications;
    private final ApplicationEventPublisher events;
    private final AppProperties properties;
    private final Clock clock;

    record Queued() {}

    @Transactional(propagation = Propagation.MANDATORY)
    public void raise(Incident incident, Severity severity, Trigger trigger, Collection<EscalationMatrix.Group> groups) {
        Instant now = clock.instant();
        Duration limit = acknowledgmentLimit(severity);
        for (EscalationMatrix.Group group : groups) {
            Notification n = new Notification();
            n.setIncident(incident);
            n.setTrigger(trigger);
            n.setSeverity(severity);
            n.setGroupCode(group.code());
            n.setRecipients(group.emails());
            n.setSubject(subject(incident, severity, trigger));
            n.setBody(body(incident, severity, trigger));
            n.setDeliveryStatus(properties.mail().enabled() ? DeliveryStatus.QUEUED : DeliveryStatus.MAIL_DISABLED);
            n.setCreatedAt(now);
            n.setAckDueAt(limit == null || trigger == Trigger.NO_ACKNOWLEDGMENT ? null : now.plus(limit));
            notifications.save(n);
        }
        events.publishEvent(new Queued());
    }

    @Transactional
    public void acknowledge(Long id, CurrentUser user) {
        Notification target = notifications.findById(id).orElseThrow(() -> ApiException.notFound("The alert"));
        if (!target.getGroupCode().equals(user.notificationGroup())) {
            throw ApiException.forbidden("Only the alerted role can acknowledge this alert.");
        }
        List<Notification> open = notifications.findByIncidentIdAndGroupCodeAndAcknowledgedAtIsNull(
                target.getIncident().getId(), target.getGroupCode());
        open.forEach(n -> {
            n.setAcknowledgedAt(clock.instant());
            n.setAcknowledgedBy(user.displayName());
        });
    }

    private Duration acknowledgmentLimit(Severity severity) {
        var limits = properties.acknowledgment();
        return switch (severity) {
            case LOW -> null;
            case MEDIUM -> Duration.ofMinutes(limits.mediumMinutes());
            case HIGH -> Duration.ofMinutes(limits.highMinutes());
            case CRITICAL -> Duration.ofMinutes(limits.criticalMinutes());
        };
    }

    private static String subject(Incident incident, Severity severity, Trigger trigger) {
        String prefix = switch (trigger) {
            case IMMEDIATE_ALERT -> "UNVERIFIED - ";
            case NO_ACKNOWLEDGMENT -> "NOT ACKNOWLEDGED - ";
            case APPROVAL, SEVERITY_REVISION -> "";
        };
        return "%s[%s] %s - %s".formatted(prefix, severity, incident.getIcn(), incident.getCategory().getName());
    }

    /** Minimum necessary information: no names, no narrative, only a link to the access-controlled record. */
    private String body(Incident incident, Severity severity, Trigger trigger) {
        String reason = switch (trigger) {
            case IMMEDIATE_ALERT -> "ComCen raised an immediate alert. Verification is still in progress.";
            case APPROVAL -> "ComCen verified this incident.";
            case SEVERITY_REVISION -> "ComCen revised the severity of this incident.";
            case NO_ACKNOWLEDGMENT -> "An earlier alert for this incident has not been acknowledged in time.";
        };
        return """
                %s

                Reference: %s
                Severity: %s
                Category: %s
                District: %s

                Open and acknowledge: %s/inbox

                This message does not replace radio or direct emergency calls.
                """.formatted(reason, incident.getIcn(), severity, incident.getCategory().getName(),
                incident.getZone().getName(), properties.baseUrl());
    }
}
