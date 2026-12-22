package com.fai.ssd;

import com.fai.ssd.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

// Accounts live in app_user, so the generated default user is switched off.
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@EnableAsync
@EnableScheduling
@EnableConfigurationProperties(AppProperties.class)
public class SsdApplication {
    public static void main(String[] args) {
        SpringApplication.run(SsdApplication.class, args);
    }
}
