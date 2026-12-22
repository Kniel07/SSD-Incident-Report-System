package com.fai.ssd.incident;

import java.time.Clock;
import java.time.Year;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Issues ICN-YEAR-0001 style numbers. The counter row stays locked until the submission commits, so numbers are
 * unique under concurrency and a failed submission leaves no gap.
 */
@Component
@RequiredArgsConstructor
class IcnGenerator {

    private final JdbcClient jdbc;
    private final PlatformTransactionManager transactions;
    private final Clock clock;

    @Transactional(propagation = Propagation.MANDATORY)
    public String next() {
        int year = Year.now(clock).getValue();
        if (increment(year) == 0) {
            startYear(year);
            increment(year);
        }
        int value = jdbc.sql("select last_value from icn_counter where icn_year = ?").param(year)
                .query(Integer.class).single();
        return "ICN-%d-%04d".formatted(year, value);
    }

    private int increment(int year) {
        return jdbc.sql("update icn_counter set last_value = last_value + 1 where icn_year = ?").param(year).update();
    }

    /** Runs in its own transaction: losing the race to create the year's row must not abort the submission. */
    private void startYear(int year) {
        var separate = new TransactionTemplate(transactions);
        separate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        try {
            separate.executeWithoutResult(s ->
                    jdbc.sql("insert into icn_counter (icn_year, last_value) values (?, 0)").param(year).update());
        } catch (DuplicateKeyException alreadyStarted) {
            // Another submission created it first.
        }
    }
}
