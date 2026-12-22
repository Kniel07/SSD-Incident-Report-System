package com.fai.ssd.notification;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface NotificationRepository extends JpaRepository<Notification, Long> {
    List<Notification> findByIncidentIdOrderByIdAsc(Long incidentId);

    @EntityGraph(attributePaths = {"incident", "incident.category", "incident.zone"})
    List<Notification> findTop100ByGroupCodeOrderByIdDesc(String groupCode);

    List<Notification> findByIncidentIdAndGroupCodeAndAcknowledgedAtIsNull(Long incidentId, String groupCode);

    @Query("select n.id from Notification n where n.deliveryStatus = com.fai.ssd.notification.DeliveryStatus.QUEUED "
            + "or (n.deliveryStatus = com.fai.ssd.notification.DeliveryStatus.FAILED and n.attempts < :maxAttempts)")
    List<Long> findUndelivered(int maxAttempts);

    @EntityGraph(attributePaths = "incident")
    List<Notification> findByAcknowledgedAtIsNullAndRemindedFalseAndAckDueAtBefore(Instant now);
}
