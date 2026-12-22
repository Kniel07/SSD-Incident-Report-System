package com.fai.ssd.report;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Who signed in, opened a case, downloaded evidence or changed configuration. */
@Component
@RequiredArgsConstructor
public class AccessLog {

    private final JdbcClient jdbc;
    private final Clock clock;

    public record Entry(long id, Instant at, String username, String action, String target, String ip) {}

    public void record(String username, String action, String target) {
        jdbc.sql("insert into access_log (at, username, action, target, ip) values (:at, :username, :action, :target, :ip)")
                .param("at", OffsetDateTime.now(clock))
                .param("username", limit(username, 60))
                .param("action", action)
                .param("target", limit(target, 200))
                .param("ip", clientIp())
                .update();
    }

    public List<Entry> latest(String query, int limit) {
        String like = "%" + (query == null ? "" : query.trim().toLowerCase()) + "%";
        return jdbc.sql("""
                        select id, at, username, action, target, ip from access_log
                        where lower(username) like :q or lower(action) like :q or lower(coalesce(target, '')) like :q
                        order by id desc limit :limit""")
                .param("q", like).param("limit", limit)
                .query((rs, n) -> new Entry(rs.getLong("id"), rs.getObject("at", OffsetDateTime.class).toInstant(),
                        rs.getString("username"), rs.getString("action"), rs.getString("target"), rs.getString("ip")))
                .list();
    }

    private static String limit(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }

    private static String clientIp() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes) {
            HttpServletRequest request = attributes.getRequest();
            return request.getRemoteAddr();
        }
        return null;
    }
}
