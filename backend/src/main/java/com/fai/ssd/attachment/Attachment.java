package com.fai.ssd.attachment;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Getter
@Setter
public class Attachment {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long incidentId;
    /** The audit event that this evidence supports. */
    private Long eventId;
    private String originalName;
    private String contentType;
    private long sizeBytes;
    private String sha256;
    private String storageKey;
    private Instant uploadedAt;
    private String custodian;
}
