package com.fai.ssd;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fai.ssd.user.AppUser;
import com.fai.ssd.user.Role;
import com.fai.ssd.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import tools.jackson.databind.json.JsonMapper;

/** Signs in through the real login endpoint and drives the HTTP API end to end. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class ApiTestBase {

    protected static final String PASSWORD = "correct-horse-1";
    private static String hash;

    @Autowired protected MockMvc mvc;
    @Autowired protected JdbcClient jdbc;
    @Autowired protected UserRepository users;
    @Autowired private PasswordEncoder passwords;
    @Autowired private JsonMapper json;

    private final Map<String, MockHttpSession> sessions = new HashMap<>();

    @BeforeEach
    void createAccounts() {
        if (hash == null) {
            hash = passwords.encode(PASSWORD);
        }
        account("guard1", Role.GUARD, null, false);
        account("guard2", Role.GUARD, null, false);
        account("comcen1", Role.COMCEN, null, false);
        account("ssd1", Role.SSD, "SUPERVISOR", false);
        account("viewer1", Role.MANAGEMENT, null, false);
        account("gm1", Role.MANAGEMENT, "FC_GM", true);
        account("dpo1", Role.AUDITOR, null, false);
        account("admin1", Role.ADMIN, null, false);
    }

    protected void account(String username, Role role, String group, boolean caseAccess) {
        AppUser u = users.findByUsernameIgnoreCase(username).orElseGet(AppUser::new);
        u.setUsername(username);
        u.setDisplayName(username);
        u.setPasswordHash(hash);
        u.setRole(role);
        u.setNotificationGroup(group);
        u.setCaseAccess(caseAccess);
        u.setEnabled(true);
        u.setMustChangePassword(false);
        u.setFailedAttempts(0);
        u.setLockedUntil(null);
        u.setCreatedAt(Instant.now());
        users.save(u);
    }

    protected ResultActions login(String username, String password, MockHttpSession session) throws Exception {
        return mvc.perform(post("/api/auth/login").session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", username, "password", password))));
    }

    protected ResultActions as(String username, MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.session(session(username)).with(csrf()));
    }

    protected ResultActions send(String username, String path, Object body) throws Exception {
        return as(username, post(path).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }

    protected ResultActions sendForm(String username, String path, Object data, MockMultipartFile... files) throws Exception {
        MockMultipartHttpServletRequestBuilder request = multipart(path);
        request.file(new MockMultipartFile("data", "data.json", "application/json", json.writeValueAsBytes(data)));
        for (MockMultipartFile file : files) {
            request.file(file);
        }
        return mvc.perform(request.session(session(username)).with(csrf()));
    }

    private MockHttpSession session(String username) throws Exception {
        MockHttpSession known = sessions.get(username);
        if (known == null) {
            known = new MockHttpSession();
            login(username, PASSWORD, known);
            sessions.put(username, known);
        }
        return known;
    }

    protected static MockMultipartFile evidence() {
        return file("evidence.jpg", 32);
    }

    protected static MockMultipartFile file(String name, int size) {
        return new MockMultipartFile("files", name, "application/octet-stream", new byte[size]);
    }

    protected Map<String, Object> report() {
        Map<String, Object> r = new HashMap<>();
        r.put("submissionKey", UUID.randomUUID().toString());
        r.put("channel", "FIELD_PATROL");
        r.put("categoryId", 1);
        r.put("guardCodeId", 1);
        r.put("dutyGuardName", "SG Test");
        r.put("occurredAt", Instant.now().minusSeconds(600).toString());
        r.put("occurredApproximate", false);
        r.put("zoneId", 7);
        r.put("locationText", "Loading bay 2");
        r.put("latitude", 14.42045);
        r.put("longitude", 121.04385);
        r.put("locationConfidence", "EXACT");
        r.put("locationSource", "MAP_PIN");
        r.put("description", "Bag taken during boarding");
        r.put("suspect", "Juan Secret");
        r.put("actionTaken", "Area searched");
        r.put("status", "OPEN");
        return r;
    }

    protected String submit(String username) throws Exception {
        return icnOf(sendForm(username, "/api/incidents", report()));
    }

    protected String submitAndApprove(String severity) throws Exception {
        String icn = submit("guard1");
        send("comcen1", "/api/incidents/" + icn + "/approve", Map.of("severity", severity, "significant", false));
        return icn;
    }

    protected static String icnOf(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.icn");
    }
}
