package com.fai.ssd.config;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class ClockConfig {
    @Bean
    Clock clock(AppProperties properties) {
        return Clock.system(properties.zoneId());
    }
}
