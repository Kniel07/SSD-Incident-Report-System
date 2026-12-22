package com.fai.ssd.incident;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** One entry of the audit trail. Rows are only ever inserted. */
@Entity
@Immutable
@Getter
@Setter
public class IncidentEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long incidentId;
    @Enumerated(EnumType.STRING)
    private EventType type;
    private Instant at;
    private Long actorId;
    private String actorName;
    @Enumerated(EnumType.STRING)
    private Shift shift;
    private String field;
    private String fromValue;
    private String toValue;
    private String note;
}
