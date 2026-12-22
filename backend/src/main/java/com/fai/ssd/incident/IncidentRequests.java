package com.fai.ssd.incident;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.time.LocalDate;

/** Request bodies accepted by {@link IncidentController}. */
final class IncidentRequests {

    private IncidentRequests() {}

    private static final String REQUIRED = "Required";

    /** Severity is absent on purpose: guards never assign it. */
    record Submission(
            @NotNull @Pattern(regexp = "[0-9a-fA-F-]{36}") String submissionKey,
            @NotNull Channel channel,
            @NotNull(message = REQUIRED) Long categoryId,
            @Size(max = 80) String subcategory,
            @NotNull(message = REQUIRED) Long guardCodeId,
            @NotBlank(message = REQUIRED) @Size(max = 120) String dutyGuardName,
            @Size(max = 120) String employer,
            @Size(max = 120) String callerName,
            @Size(max = 120) String callerDepartment,
            @NotNull(message = REQUIRED) Instant occurredAt,
            boolean occurredApproximate,
            @NotNull(message = REQUIRED) Long zoneId,
            @NotBlank(message = REQUIRED) @Size(max = 300) String locationText,
            @DecimalMin("14.40") @DecimalMax("14.44") Double latitude,
            @DecimalMin("121.02") @DecimalMax("121.06") Double longitude,
            @NotNull LocationConfidence locationConfidence,
            @NotNull LocationSource locationSource,
            @NotBlank(message = REQUIRED) @Size(max = 4000) String description,
            @Size(max = 500) String suspect,
            @Size(max = 500) String victim,
            @Size(max = 500) String witness,
            @Size(max = 500) String responders,
            @NotBlank(message = REQUIRED) @Size(max = 2000) String actionTaken,
            @NotNull(message = REQUIRED) IncidentStatus status,
            @Size(max = 500) String lateEntryReason) {}

    /** ComCen completes what guards are not asked for: subcategory and map pin. Null parts leave the report as is. */
    record Approval(@NotNull(message = "Select a severity level") Severity severity,
                    @NotNull(message = "Answer whether the report is significant") Boolean significant,
                    @Size(max = 2000) String remarks,
                    @Size(max = 80) String subcategory, Long zoneId,
                    @DecimalMin("14.40") @DecimalMax("14.44") Double latitude,
                    @DecimalMin("121.02") @DecimalMax("121.06") Double longitude,
                    Boolean pinApproximate) {}

    record Alert(@NotNull Severity severity) {}

    record Reason(@NotBlank(message = REQUIRED) @Size(max = 2000) String reason) {}

    record Duplicate(@NotBlank(message = REQUIRED) String originalIcn, @Size(max = 2000) String remarks) {}

    record StatusUpdate(@NotNull(message = REQUIRED) IncidentStatus status,
                        @NotBlank(message = REQUIRED) @Size(max = 2000) String notes,
                        @Size(max = 120) String referralAgency,
                        @Size(max = 120) String referralReference) {}

    record SeverityRevision(@NotNull Severity severity, @NotBlank(message = REQUIRED) @Size(max = 2000) String reason) {}

    record FollowUp(@NotBlank(message = REQUIRED) @Size(max = 120) String actionOwner,
                    @NotNull(message = REQUIRED) LocalDate dueDate) {}

    /** A null field means "leave as is". */
    record Correction(Long categoryId, @Size(max = 80) String subcategory, Instant occurredAt, Long zoneId,
                      @Size(max = 300) String locationText,
                      @DecimalMin("14.40") @DecimalMax("14.44") Double latitude,
                      @DecimalMin("121.02") @DecimalMax("121.06") Double longitude,
                      @Size(max = 4000) String description, @Size(max = 500) String suspect,
                      @Size(max = 500) String victim, @Size(max = 500) String witness,
                      @Size(max = 500) String responders, @Size(max = 2000) String actionTaken,
                      Boolean significant, @NotBlank(message = REQUIRED) @Size(max = 2000) String reason) {}

    record Text(@NotBlank(message = REQUIRED) @Size(max = 2000) String text) {}
}
