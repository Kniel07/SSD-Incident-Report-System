package com.fai.ssd.user;

/** Access groups from section 8 of the project brief. */
public enum Role {
    /** Roving guard or agency supervisor: submits and follows own reports only. */
    GUARD,
    /** 24/7 Command Center reviewer: hotline intake, verification, severity, status updates. */
    COMCEN,
    /** FAI-SSD business owner: case management, closure, controlled vocabulary. */
    SSD,
    /** Executive or property management: summaries, with case detail only when granted. */
    MANAGEMENT,
    /** Data Privacy Compliance Officer / governance: summaries and access logs. */
    AUDITOR,
    /** IT administrator: accounts and configuration, never case content. */
    ADMIN
}
