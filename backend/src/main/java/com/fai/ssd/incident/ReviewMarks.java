package com.fai.ssd.incident;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Each user's private "I have reviewed this" marks, used to track progress on the incident map. */
@Component
@RequiredArgsConstructor
public class ReviewMarks {

    private final JdbcClient jdbc;
    private final Clock clock;

    @Transactional
    public void set(Long incidentId, Long userId, boolean reviewed) {
        jdbc.sql("delete from incident_review where incident_id = ? and user_id = ?").params(incidentId, userId).update();
        if (reviewed) {
            jdbc.sql("insert into incident_review (incident_id, user_id, reviewed_at) values (?, ?, ?)")
                    .params(incidentId, userId, OffsetDateTime.now(clock)).update();
        }
    }

    public Set<Long> of(Long userId) {
        return new HashSet<>(jdbc.sql("select incident_id from incident_review where user_id = ?")
                .param(userId).query(Long.class).list());
    }
}
