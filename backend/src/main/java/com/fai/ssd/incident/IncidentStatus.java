package com.fai.ssd.incident;

/** Operational status, as listed in section 4.1 of the brief. */
public enum IncidentStatus {
    OPEN("Open"),
    PENDING("Pending"),
    TURNED_OVER_BARANGAY("Turned Over to Barangay"),
    TURNED_OVER_PNP("Turned Over to PNP/Traffic Bureau"),
    RESOLVED("Resolved");

    private final String label;

    IncidentStatus(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }

    /** Nothing further is expected from FAI, so the record may be closed. */
    public boolean isFinished() {
        return this != OPEN && this != PENDING;
    }
}
