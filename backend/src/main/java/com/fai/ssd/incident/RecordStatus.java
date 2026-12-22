package com.fai.ssd.incident;

/** Position of the record in the review process (Appendix B of the brief). */
public enum RecordStatus {
    REPORTED, PENDING_CLARIFICATION, VERIFIED, DUPLICATE, CLOSED;

    public boolean awaitsReview() {
        return this == REPORTED || this == PENDING_CLARIFICATION;
    }
}
