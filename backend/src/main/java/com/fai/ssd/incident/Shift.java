package com.fai.ssd.incident;

import com.fai.ssd.config.AppProperties;
import java.time.Instant;
import java.time.LocalTime;

/** ComCen duty roster: three operators on days, three on nights. Derived from the server clock, never typed in. */
public enum Shift {
    DAY, NIGHT;

    static Shift at(Instant instant, AppProperties properties) {
        LocalTime time = instant.atZone(properties.zoneId()).toLocalTime();
        AppProperties.Shift hours = properties.shift();
        return !time.isBefore(hours.dayStartsAt()) && time.isBefore(hours.nightStartsAt()) ? DAY : NIGHT;
    }
}
