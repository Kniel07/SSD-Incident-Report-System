package com.fai.ssd.incident;

import com.fai.ssd.attachment.Attachment;
import com.fai.ssd.notification.DeliveryStatus;
import com.fai.ssd.notification.Notification;
import com.fai.ssd.notification.Trigger;
import com.fai.ssd.reference.Category;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Response bodies returned by {@link IncidentController}. */
public final class IncidentViews {

    private IncidentViews() {}

    public record CategoryRef(Long id, String name, String icon, String color) {
        public static CategoryRef of(Category c) {
            return new CategoryRef(c.getId(), c.getName(), c.getIcon(), c.getColor());
        }
    }

    /** A list row. Carries no personal data beyond the duty guard's name. */
    public record Summary(String icn, RecordStatus recordStatus, IncidentStatus status, Channel channel,
                          CategoryRef category, Severity severity, String zone, String locationText,
                          String dutyGuardName, Instant occurredAt, Instant submittedAt, Instant updatedAt,
                          LocalDate dueDate, boolean overdue) {
        static Summary of(Incident i, LocalDate today) {
            return new Summary(i.getIcn(), i.getRecordStatus(), i.getStatus(), i.getChannel(),
                    CategoryRef.of(i.getCategory()), i.getSeverity(), i.getZone().getName(), i.getLocationText(),
                    i.getDutyGuardName(), i.getOccurredAt(), i.getSubmittedAt(), i.getUpdatedAt(), i.getDueDate(),
                    i.isOverdue(today));
        }
    }

    record File(Long id, String name, String contentType, long sizeBytes, String sha256, Instant uploadedAt,
                String custodian) {
        static File of(Attachment a) {
            return new File(a.getId(), a.getOriginalName(), a.getContentType(), a.getSizeBytes(), a.getSha256(),
                    a.getUploadedAt(), a.getCustodian());
        }
    }

    record Event(Long id, EventType type, Instant at, String actor, Shift shift, String field, String from, String to,
                 String note, List<File> files) {}

    record Alert(Long id, Trigger trigger, Severity severity, String group, DeliveryStatus delivery, Instant createdAt,
                 Instant sentAt, Instant ackDueAt, Instant acknowledgedAt, String acknowledgedBy) {
        static Alert of(Notification n, String groupName) {
            return new Alert(n.getId(), n.getTrigger(), n.getSeverity(), groupName, n.getDeliveryStatus(),
                    n.getCreatedAt(), n.getSentAt(), n.getAckDueAt(), n.getAcknowledgedAt(), n.getAcknowledgedBy());
        }
    }

    record Detail(Summary summary, String subcategory, String guardCode, String employer,
                  String callerName, String callerDepartment, boolean occurredApproximate, Long zoneId,
                  Double latitude, Double longitude, LocationConfidence locationConfidence,
                  LocationSource locationSource, String description, String suspect, String victim, String witness,
                  String responders, String actionTaken, String lateEntryReason, String referralAgency,
                  String referralReference, String actionOwner, Instant approvedAt, Shift approvalShift,
                  String reviewerRemarks, Boolean significant, String clarificationRequest, String duplicateOfIcn, Instant closedAt,
                  String closureBasis, boolean reviewed, List<Event> events, List<Alert> alerts,
                  List<Summary> possibleDuplicates) {}

    record Receipt(String icn, Instant submittedAt) {}

    record PageView(List<Summary> items, long total, int page, int size) {}
}
