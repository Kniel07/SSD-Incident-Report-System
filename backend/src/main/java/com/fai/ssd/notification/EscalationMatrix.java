package com.fai.ssd.notification;

import com.fai.ssd.incident.Severity;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Which role groups are alerted at each severity (section 7 of the brief). Held in the database. */
@Component
@RequiredArgsConstructor
public class EscalationMatrix {

    private final JdbcClient jdbc;

    public record Group(String code, String name, String emails) {}

    public List<Group> groups() {
        return jdbc.sql("select code, name, emails from notification_group order by sort_order").query(Group.class).list();
    }

    public List<Group> groupsFor(Severity severity) {
        return jdbc.sql("""
                        select g.code, g.name, g.emails from notification_group g
                        join escalation_rule r on r.group_code = g.code
                        where r.severity = ? order by g.sort_order""")
                .param(severity.name()).query(Group.class).list();
    }

    public Map<Severity, List<String>> groupNamesBySeverity() {
        Map<Severity, List<String>> result = new EnumMap<>(Severity.class);
        for (Severity severity : Severity.values()) {
            result.put(severity, groupsFor(severity).stream().map(Group::name).toList());
        }
        return result;
    }

    public Optional<Group> find(String code) {
        return groups().stream().filter(g -> g.code().equals(code)).findFirst();
    }

    /** The next group up the chain, used when an alert is not acknowledged in time. */
    public Optional<Group> above(String code) {
        List<Group> chain = groups();
        for (int i = 0; i < chain.size() - 1; i++) {
            if (chain.get(i).code().equals(code)) {
                return Optional.of(chain.get(i + 1));
            }
        }
        return Optional.empty();
    }

    public boolean updateEmails(String code, String emails) {
        return jdbc.sql("update notification_group set emails = ? where code = ?").params(emails, code).update() == 1;
    }
}
