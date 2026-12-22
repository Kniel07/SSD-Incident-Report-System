package com.fai.ssd.notification;

import com.fai.ssd.incident.Incident;
import com.fai.ssd.incident.Severity;
import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

/** One alert to one role group. Delivery and acknowledgment are tracked separately. */
@Entity
@Getter
@Setter
public class Notification {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private Incident incident;
    @Enumerated(EnumType.STRING)
    @Column(name = "trigger_type")
    private Trigger trigger;
    @Enumerated(EnumType.STRING)
    private Severity severity;
    private String groupCode;
    private String recipients;
    private String subject;
    private String body;
    @Enumerated(EnumType.STRING)
    private DeliveryStatus deliveryStatus;
    private int attempts;
    private String lastError;
    private Instant createdAt;
    private Instant sentAt;
    private Instant ackDueAt;
    private boolean reminded;
    private Instant acknowledgedAt;
    private String acknowledgedBy;
}
