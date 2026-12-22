package com.fai.ssd.notification;

import com.fai.ssd.config.AppProperties;
import java.time.Clock;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

/** Sends queued alerts right after commit, and retries failures once a minute. Assumes a single application instance. */
@Slf4j
@Component
@RequiredArgsConstructor
class NotificationDispatcher {

    private static final int MAX_ATTEMPTS = 5;

    private final NotificationRepository notifications;
    private final ObjectProvider<JavaMailSender> mailSender;
    private final PlatformTransactionManager transactions;
    private final AppProperties properties;
    private final Clock clock;

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void afterCommit(NotificationService.Queued event) {
        deliverPending();
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    synchronized void deliverPending() {
        if (properties.mail().enabled()) {
            notifications.findUndelivered(MAX_ATTEMPTS).forEach(this::deliver);
        }
    }

    private void deliver(Long id) {
        var tx = new TransactionTemplate(transactions);
        Notification n = notifications.findById(id).orElseThrow();
        String error = null;
        try {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setFrom(properties.mail().from());
            message.setTo(n.getRecipients().split("\\s*,\\s*"));
            message.setSubject(n.getSubject());
            message.setText(n.getBody());
            mailSender.getObject().send(message);
        } catch (RuntimeException e) {
            log.error("Alert {} could not be sent", id, e);
            error = String.valueOf(e.getMessage());
        }
        String failure = error;
        tx.executeWithoutResult(s -> {
            Notification current = notifications.findById(id).orElseThrow();
            current.setAttempts(current.getAttempts() + 1);
            current.setDeliveryStatus(failure == null ? DeliveryStatus.SENT : DeliveryStatus.FAILED);
            current.setSentAt(failure == null ? clock.instant() : null);
            current.setLastError(failure == null ? null : failure.substring(0, Math.min(failure.length(), 500)));
        });
    }
}
