package com.fai.ssd;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Instant;
import java.time.Year;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;

class IncidentWorkflowTest extends ApiTestBase {

    @Test
    void submissionGetsAnIcnInTheAgreedFormatAndWaitsForReview() throws Exception {
        String icn = submit("guard1");
        assertThat(icn).matches("ICN-" + Year.now() + "-\\d{4}");
        as("comcen1", get("/api/incidents/queue")).andExpect(jsonPath("$[*].icn", hasItem(icn)));
        as("comcen1", get("/api/incidents")).andExpect(jsonPath("$.items[*].icn", not(hasItem(icn))));
    }

    @Test
    void retriedSubmissionReturnsTheSameIcn() throws Exception {
        Map<String, Object> report = report();
        String first = icnOf(sendForm("guard1", "/api/incidents", report));
        assertThat(icnOf(sendForm("guard1", "/api/incidents", report))).isEqualTo(first);
    }

    @Test
    void concurrentSubmissionsNeverShareAnIcn() throws Exception {
        submit("guard1");
        try (var pool = Executors.newFixedThreadPool(8)) {
            List<Callable<String>> jobs = new ArrayList<>();
            for (int n = 0; n < 24; n++) {
                jobs.add(() -> submit("guard1"));
            }
            List<String> icns = new ArrayList<>();
            for (var result : pool.invokeAll(jobs)) {
                icns.add(result.get());
            }
            assertThat(icns).doesNotHaveDuplicates().hasSize(24);
        }
    }

    @Test
    void approvalCommitsRecordTimestampShiftAndAlertsTogether() throws Exception {
        String icn = submit("guard1");
        send("comcen1", "/api/incidents/" + icn + "/approve", Map.of("severity", "HIGH", "significant", true, "remarks", "Seen on CCTV"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.recordStatus").value("VERIFIED"))
                .andExpect(jsonPath("$.approvedAt").exists())
                .andExpect(jsonPath("$.approvalShift", oneOf("DAY", "NIGHT")))
                .andExpect(jsonPath("$.alerts[*].group",
                        contains("Supervisor", "Manager", "Department Head", "Filinvest City GM")))
                .andExpect(jsonPath("$.events[*].type", contains("SUBMITTED", "CORRECTED", "APPROVED")));
        as("comcen1", get("/api/incidents")).andExpect(jsonPath("$.items[*].icn", hasItem(icn)));
    }

    @Test
    void everySeverityAlertsExactlyItsTier() throws Exception {
        Map<String, Integer> expected = Map.of("LOW", 1, "MEDIUM", 2, "HIGH", 4, "CRITICAL", 5);
        for (var tier : expected.entrySet()) {
            as("comcen1", get("/api/incidents/" + submitAndApprove(tier.getKey())))
                    .andExpect(jsonPath("$.alerts", hasSize(tier.getValue())));
        }
    }

    @Test
    void comcenCompletesPinAndSubcategoryAtApproval() throws Exception {
        Map<String, Object> report = report();
        report.putAll(Map.of("locationConfidence", "DISTRICT_ONLY", "locationSource", "DISTRICT", "employer", "Typed Agency"));
        report.remove("latitude");
        report.remove("longitude");
        String icn = icnOf(sendForm("guard1", "/api/incidents", report));
        String approve = "/api/incidents/" + icn + "/approve";
        send("comcen1", approve, Map.of("severity", "LOW", "significant", false, "subcategory", "Collision")).andExpect(status().isBadRequest());
        send("comcen1", approve, Map.of("severity", "LOW", "significant", false, "subcategory", "Shoplifting", "zoneId", 6,
                "latitude", 14.417, "longitude", 121.0407, "pinApproximate", true))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guardCode").value("OIC"))
                .andExpect(jsonPath("$.employer", not("Typed Agency")))
                .andExpect(jsonPath("$.subcategory").value("Shoplifting"))
                .andExpect(jsonPath("$.zoneId").value(6))
                .andExpect(jsonPath("$.latitude").value(14.417))
                .andExpect(jsonPath("$.locationConfidence").value("APPROXIMATE"))
                .andExpect(jsonPath("$.events[*].field", hasItems("Subcategory", "District", "Map pin")));
    }

    @Test
    void significanceIsRequiredCorrectableAndHiddenFromGuards() throws Exception {
        String path = "/api/incidents/" + submit("guard1");
        send("comcen1", path + "/approve", Map.of("severity", "LOW")).andExpect(status().isBadRequest());
        send("comcen1", path + "/approve", Map.of("severity", "LOW", "significant", true))
                .andExpect(status().isOk()).andExpect(jsonPath("$.significant").value(true));
        as("guard1", get(path)).andExpect(status().isOk()).andExpect(jsonPath("$.significant").doesNotExist());
        send("comcen1", path + "/correction", Map.of("significant", false, "reason", "Reassessed"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.significant").value(false))
                .andExpect(jsonPath("$.events[-1:].from").value("Yes")).andExpect(jsonPath("$.events[-1:].to").value("No"));
    }

    @Test
    void renamedCodeNamesDoNotRewriteOldReports() throws Exception {
        String icn = submit("guard1");
        as("admin1", put("/api/reference/guard-codes/1").with(csrf()).contentType("application/json")
                .content("{\"name\":\"Falcon\",\"active\":true}")).andExpect(status().isOk());
        as("comcen1", get("/api/incidents/" + icn)).andExpect(jsonPath("$.guardCode").value("OIC"));
        as("admin1", put("/api/reference/guard-codes/1").with(csrf()).contentType("application/json")
                .content("{\"name\":\"OIC\",\"active\":true}")).andExpect(status().isOk());
    }

    @Test
    void approvalNeedsASeverityAndHappensOnce() throws Exception {
        String icn = submit("guard1");
        send("comcen1", "/api/incidents/" + icn + "/approve", Map.of()).andExpect(status().isBadRequest());
        send("comcen1", "/api/incidents/" + icn + "/approve", Map.of("severity", "LOW", "significant", false)).andExpect(status().isOk());
        send("comcen1", "/api/incidents/" + icn + "/approve", Map.of("severity", "CRITICAL", "significant", false)).andExpect(status().isConflict());
    }

    @Test
    void criticalEventCanAlertBeforeVerification() throws Exception {
        String icn = submit("guard1");
        send("comcen1", "/api/incidents/" + icn + "/immediate-alert", Map.of("severity", "LOW")).andExpect(status().isBadRequest());
        send("comcen1", "/api/incidents/" + icn + "/immediate-alert", Map.of("severity", "CRITICAL"))
                .andExpect(jsonPath("$.alerts", hasSize(5)))
                .andExpect(jsonPath("$.summary.recordStatus").value("REPORTED"));
    }

    @Test
    void alertTextCarriesNoNamesOrNarrative() throws Exception {
        String icn = submitAndApprove("LOW");
        String text = jdbc.sql("select n.subject || n.body from notification n join incident i on i.id = n.incident_id where i.icn = ?")
                .param(icn).query(String.class).single();
        assertThat(text).contains(icn).doesNotContain("Juan", "Bag taken", "Loading bay");
    }

    @Test
    void statusUpdateWithoutEvidenceIsRefused() throws Exception {
        String icn = submitAndApprove("MEDIUM");
        Map<String, Object> update = Map.of("status", "RESOLVED", "notes", "Settled");
        sendForm("comcen1", "/api/incidents/" + icn + "/status", update)
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("evidence")));
        sendForm("comcen1", "/api/incidents/" + icn + "/status", update, file("empty.jpg", 0)).andExpect(status().isBadRequest());
        sendForm("comcen1", "/api/incidents/" + icn + "/status", update, evidence())
                .andExpect(jsonPath("$.summary.status").value("RESOLVED"))
                .andExpect(jsonPath("$.events[3].type").value("STATUS_UPDATED"))
                .andExpect(jsonPath("$.events[3].files", hasSize(1)))
                .andExpect(jsonPath("$.events[3].files[0].sha256").isNotEmpty());
    }

    @Test
    void unverifiedReportsCannotBeManaged() throws Exception {
        sendForm("comcen1", "/api/incidents/" + submit("guard1") + "/status",
                Map.of("status", "RESOLVED", "notes", "x"), evidence()).andExpect(status().isConflict());
    }

    @Test
    void totalAttachmentSizeAndTypeAreEnforced() throws Exception {
        sendForm("guard1", "/api/incidents", report(), file("a.jpg", 1024), file("b.jpg", 1024)).andExpect(status().isCreated());
        sendForm("guard1", "/api/incidents", report(), file("a.jpg", 1024), file("b.jpg", 1025)).andExpect(status().is(413));
        sendForm("guard1", "/api/incidents", report(), file("tool.exe", 10)).andExpect(status().isBadRequest());
        sendForm("guard1", "/api/incidents", report(), file("page.html", 10)).andExpect(status().isBadRequest());
    }

    @Test
    void clarificationRoundTripKeepsHistory() throws Exception {
        String icn = submit("guard1");
        send("comcen1", "/api/incidents/" + icn + "/clarification", Map.of("reason", "Which bay?"))
                .andExpect(jsonPath("$.summary.recordStatus").value("PENDING_CLARIFICATION"));
        sendForm("guard2", "/api/incidents/" + icn + "/clarification-answer", Map.of("text", "x")).andExpect(status().isNotFound());
        sendForm("guard1", "/api/incidents/" + icn + "/clarification-answer", Map.of("text", "Bay 2"), evidence())
                .andExpect(jsonPath("$.summary.recordStatus").value("REPORTED"))
                .andExpect(jsonPath("$.events[*].type", contains("SUBMITTED", "CLARIFICATION_REQUESTED", "CLARIFICATION_ANSWERED")));
    }

    @Test
    void similarReportsAreFlaggedAndCanBeLinked() throws Exception {
        String original = submit("guard1");
        String copy = submit("guard2");
        as("comcen1", get("/api/incidents/" + copy)).andExpect(jsonPath("$.possibleDuplicates[*].icn", hasItem(original)));
        send("comcen1", "/api/incidents/" + copy + "/duplicate", Map.of("originalIcn", copy)).andExpect(status().isBadRequest());
        send("comcen1", "/api/incidents/" + copy + "/duplicate", Map.of("originalIcn", original))
                .andExpect(jsonPath("$.summary.recordStatus").value("DUPLICATE"))
                .andExpect(jsonPath("$.duplicateOfIcn").value(original));
        as("comcen1", get("/api/map/incidents")).andExpect(jsonPath("$.markers[*].icn", not(hasItem(copy))));
    }

    @Test
    void correctionKeepsPriorValueAndReason() throws Exception {
        String icn = submitAndApprove("LOW");
        send("ssd1", "/api/incidents/" + icn + "/correction", Map.of("suspect", "Unidentified")).andExpect(status().isBadRequest());
        send("ssd1", "/api/incidents/" + icn + "/correction", Map.of("suspect", "Unidentified", "reason", "Wrong name"))
                .andExpect(jsonPath("$.suspect").value("Unidentified"))
                .andExpect(jsonPath("$.events[3].field").value("Suspect"))
                .andExpect(jsonPath("$.events[3].from").value("Juan Secret"))
                .andExpect(jsonPath("$.events[3].note").value("Wrong name"));
    }

    @Test
    void severityRevisionAlertsOnlyNewlyReachedGroups() throws Exception {
        String icn = submitAndApprove("MEDIUM");
        send("comcen1", "/api/incidents/" + icn + "/severity", Map.of("severity", "HIGH", "reason", "Injury found"))
                .andExpect(jsonPath("$.alerts[?(@.trigger == 'SEVERITY_REVISION')].group",
                        contains("Department Head", "Filinvest City GM")));
    }

    @Test
    void closureNeedsAFinishedStatusEvidenceAndTheOwner() throws Exception {
        String icn = submitAndApprove("LOW");
        String close = "/api/incidents/" + icn + "/close";
        sendForm("ssd1", close, Map.of("text", "Done"), evidence()).andExpect(status().isConflict());
        sendForm("comcen1", "/api/incidents/" + icn + "/status", Map.of("status", "RESOLVED", "notes", "ok"), evidence());
        sendForm("ssd1", close, Map.of("text", "Done")).andExpect(status().isBadRequest());
        sendForm("comcen1", close, Map.of("text", "Done"), evidence()).andExpect(status().isForbidden());
        sendForm("ssd1", close, Map.of("text", "Done"), evidence()).andExpect(jsonPath("$.summary.recordStatus").value("CLOSED"));
        sendForm("comcen1", "/api/incidents/" + icn + "/status", Map.of("status", "OPEN", "notes", "x"), evidence())
                .andExpect(status().isConflict());
        send("ssd1", "/api/incidents/" + icn + "/reopen", Map.of("reason", " ")).andExpect(status().isBadRequest());
        send("ssd1", "/api/incidents/" + icn + "/reopen", Map.of("reason", "New CCTV"))
                .andExpect(jsonPath("$.summary.status").value("OPEN"))
                .andExpect(jsonPath("$.summary.recordStatus").value("VERIFIED"));
    }

    @Test
    void lateEntryKeepsBothTimes() throws Exception {
        Map<String, Object> report = report();
        String occurred = Instant.now().minusSeconds(86_400).toString();
        report.put("occurredAt", occurred);
        report.put("lateEntryReason", "System outage");
        String icn = icnOf(sendForm("guard1", "/api/incidents", report));
        as("comcen1", get("/api/incidents/" + icn))
                .andExpect(jsonPath("$.lateEntryReason").value("System outage"))
                .andExpect(jsonPath("$.summary.occurredAt", startsWith(occurred.substring(0, 19))))
                .andExpect(jsonPath("$.summary.submittedAt", not(startsWith(occurred.substring(0, 10)))));
        report = report();
        report.put("occurredAt", Instant.now().plusSeconds(3600).toString());
        sendForm("guard1", "/api/incidents", report).andExpect(status().isBadRequest());
    }

    @Test
    void acknowledgmentIsLimitedToTheAlertedRole() throws Exception {
        submitAndApprove("HIGH");
        String inbox = as("ssd1", get("/api/notifications")).andReturn().getResponse().getContentAsString();
        int id = com.jayway.jsonpath.JsonPath.read(inbox, "$[0].id");
        as("gm1", post("/api/notifications/" + id + "/acknowledge")).andExpect(status().isForbidden());
        as("ssd1", post("/api/notifications/" + id + "/acknowledge")).andExpect(status().isNoContent());
        as("ssd1", get("/api/notifications")).andExpect(jsonPath("$[0].acknowledgedBy").value("ssd1"));
    }
}
