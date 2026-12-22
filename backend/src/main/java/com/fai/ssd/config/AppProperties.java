package com.fai.ssd.config;

import java.nio.file.Path;
import java.time.LocalTime;
import java.time.ZoneId;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app")
public record AppProperties(
        String baseUrl,
        ZoneId zoneId,
        Storage storage,
        Shift shift,
        Mail mail,
        Acknowledgment acknowledgment,
        MapFeature map,
        BootstrapAdmin bootstrapAdmin) {

    public record Storage(Path path, long maxSubmissionBytes) {}

    public record Shift(LocalTime dayStartsAt, LocalTime nightStartsAt) {}

    public record Mail(boolean enabled, String from) {}

    public record Acknowledgment(int mediumMinutes, int highMinutes, int criticalMinutes) {}

    public record MapFeature(boolean enabled) {}

    public record BootstrapAdmin(String username, String password) {}
}
