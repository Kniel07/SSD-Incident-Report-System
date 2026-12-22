package com.fai.ssd;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

class AccessControlTest extends ApiTestBase {

    @Test
    void anonymousAndForgedRequestsAreRefused() throws Exception {
        for (String path : List.of("/api/incidents", "/api/map/incidents", "/api/reference", "/api/dashboard")) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/auth/login").contentType("application/json").content("{}")).andExpect(status().isForbidden());
    }

    @Test
    void repeatedFailuresLockTheAccount() throws Exception {
        for (int n = 0; n < 5; n++) {
            login("guard2", "wrong", new MockHttpSession()).andExpect(status().isUnauthorized());
        }
        login("guard2", PASSWORD, new MockHttpSession()).andExpect(status().isUnauthorized());
    }

    @Test
    void guardsSeeOnlyTheirOwnReportsAndNoDatabase() throws Exception {
        String icn = submit("guard1");
        as("guard1", get("/api/incidents/" + icn)).andExpect(status().isOk())
                .andExpect(jsonPath("$.alerts", empty())).andExpect(jsonPath("$.possibleDuplicates", empty()));
        as("guard2", get("/api/incidents/" + icn)).andExpect(status().isNotFound());
        as("guard1", get("/api/incidents")).andExpect(status().isForbidden());
        as("guard1", get("/api/incidents/queue")).andExpect(status().isForbidden());
        as("guard1", get("/api/map/incidents")).andExpect(status().isForbidden());
        send("guard1", "/api/incidents/" + icn + "/approve", Map.of("severity", "LOW", "significant", false)).andExpect(status().isForbidden());
    }

    @Test
    void intakeChannelFollowsTheRole() throws Exception {
        Map<String, Object> hotline = report();
        hotline.put("channel", "COMCEN_HOTLINE");
        sendForm("guard1", "/api/incidents", hotline).andExpect(status().isForbidden());
        sendForm("comcen1", "/api/incidents", hotline).andExpect(status().isBadRequest());
        hotline.put("callerName", "Facilities caller");
        sendForm("comcen1", "/api/incidents", hotline).andExpect(status().isCreated());
        sendForm("ssd1", "/api/incidents", report()).andExpect(status().isForbidden());
    }

    @Test
    void severityBelongsToComCen() throws Exception {
        String icn = submitAndApprove("LOW");
        send("ssd1", "/api/incidents/" + icn + "/severity", Map.of("severity", "HIGH", "reason", "x")).andExpect(status().isForbidden());
    }

    @Test
    void viewersWithoutCaseAccessGetAGeneralizedMap() throws Exception {
        String icn = submitAndApprove("HIGH");
        as("viewer1", get("/api/map/incidents"))
                .andExpect(jsonPath("$.generalized").value(true))
                .andExpect(jsonPath("$.markers", not(empty())))
                .andExpect(jsonPath("$.markers[*].icn", everyItem(nullValue())))
                .andExpect(jsonPath("$.markers[*].place", everyItem(nullValue())))
                .andExpect(jsonPath("$.markers[*].latitude", not(hasItem(14.42045))));
        as("viewer1", get("/api/incidents/" + icn)).andExpect(status().isNotFound());
        as("viewer1", get("/api/incidents")).andExpect(status().isForbidden());
        as("gm1", get("/api/map/incidents")).andExpect(jsonPath("$.generalized").value(false))
                .andExpect(jsonPath("$.markers[*].icn", hasItem(icn)));
        as("gm1", get("/api/incidents/" + icn)).andExpect(status().isOk());
    }

    @Test
    void unverifiedReportsStayOffTheManagementMap() throws Exception {
        String icn = submit("guard1");
        as("comcen1", get("/api/map/incidents")).andExpect(jsonPath("$.markers[*].icn", hasItem(icn)));
        as("gm1", get("/api/map/incidents")).andExpect(jsonPath("$.markers[*].icn", not(hasItem(icn))));
    }

    @Test
    void administratorsCannotOpenCases() throws Exception {
        String icn = submitAndApprove("LOW");
        as("admin1", get("/api/incidents/" + icn)).andExpect(status().isNotFound());
        as("admin1", get("/api/map/incidents")).andExpect(status().isForbidden());
        as("comcen1", get("/api/admin/users")).andExpect(status().isForbidden());
    }

    @Test
    void disablingAnAccountEndsItsSessionAtOnce() throws Exception {
        as("guard2", get("/api/incidents/mine")).andExpect(status().isOk());
        long id = users.findByUsernameIgnoreCase("guard2").orElseThrow().getId();
        as("admin1", put("/api/admin/users/" + id).contentType("application/json").content("""
                {"username":"guard2","displayName":"g","role":"GUARD","caseAccess":false,"enabled":false}"""))
                .andExpect(status().isOk());
        as("guard2", get("/api/incidents/mine")).andExpect(status().isUnauthorized());
    }

    @Test
    void openingCasesAndEvidenceIsLogged() throws Exception {
        String icn = icnOf(sendForm("guard1", "/api/incidents", report(), evidence()));
        String detail = as("comcen1", get("/api/incidents/" + icn)).andReturn().getResponse().getContentAsString();
        int file = JsonPath.read(detail, "$.events[0].files[0].id");
        as("comcen1", get("/api/incidents/" + icn + "/attachments/" + file)).andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", startsWith("attachment")));
        as("guard2", get("/api/incidents/" + icn + "/attachments/" + file)).andExpect(status().isNotFound());
        as("dpo1", get("/api/audit/access-log").param("q", icn))
                .andExpect(jsonPath("$[*].action", hasItems("CASE_VIEWED", "EVIDENCE_DOWNLOADED")));
        as("ssd1", get("/api/audit/access-log")).andExpect(status().isForbidden());
    }

    @Test
    void onlyTheAdministratorChangesReferenceLists() throws Exception {
        for (String user : java.util.List.of("guard1", "comcen1", "ssd1", "gm1", "dpo1")) {
            send(user, "/api/reference/guard-codes", Map.of("name", "Falcon", "active", true)).andExpect(status().isForbidden());
            as(user, get("/api/reference/notification-groups")).andExpect(status().isForbidden());
        }
        as("admin1", get("/api/reference/notification-groups")).andExpect(status().isOk());
    }

    @Test
    void dashboardCountsWithoutPersonalData() throws Exception {
        submitAndApprove("LOW");
        String today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Manila")).toString();
        as("viewer1", get("/api/dashboard").param("from", java.time.LocalDate.parse(today).minusDays(1).toString()).param("to", today))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified", greaterThan(0)))
                .andExpect(content().string(not(containsString("Juan Secret"))));
    }

    @Test
    void searchTreatsWildcardsLiterally() throws Exception {
        String icn = submitAndApprove("LOW");
        as("comcen1", get("/api/incidents").param("q", icn.toLowerCase())).andExpect(jsonPath("$.total").value(1));
        as("comcen1", get("/api/incidents").param("q", "%%")).andExpect(jsonPath("$.total").value(0));
    }
}
