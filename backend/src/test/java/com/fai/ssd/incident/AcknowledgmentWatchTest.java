package com.fai.ssd.incident;

import static org.assertj.core.api.Assertions.assertThat;

import com.fai.ssd.ApiTestBase;
import java.time.OffsetDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AcknowledgmentWatchTest extends ApiTestBase {

    @Autowired private AcknowledgmentWatch watch;

    @Test
    void silentGroupIsRemindedOnceAndTheNextGroupUpIsAlerted() throws Exception {
        String icn = submitAndApprove("MEDIUM");
        // The supervisor's deadline has passed; the manager's has not.
        jdbc.sql("""
                update notification set ack_due_at = :past where group_code = 'SUPERVISOR'
                and incident_id = (select id from incident where icn = :icn)""")
                .param("past", OffsetDateTime.now().minusMinutes(1)).param("icn", icn).update();

        watch.remind();
        watch.remind();

        assertThat(reminders(icn)).hasSize(2).contains("SUPERVISOR");
    }

    @Test
    void acknowledgedAlertsAreLeftAlone() throws Exception {
        String icn = submitAndApprove("MEDIUM");
        jdbc.sql("""
                update notification set ack_due_at = :past, acknowledged_at = :past
                where incident_id = (select id from incident where icn = :icn)""")
                .param("past", OffsetDateTime.now().minusMinutes(1)).param("icn", icn).update();

        watch.remind();

        assertThat(reminders(icn)).isEmpty();
    }

    private List<String> reminders(String icn) {
        return jdbc.sql("""
                select group_code from notification where trigger_type = 'NO_ACKNOWLEDGMENT'
                and incident_id = (select id from incident where icn = :icn)""").param("icn", icn).query(String.class).list();
    }
}
