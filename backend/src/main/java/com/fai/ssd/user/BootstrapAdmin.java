package com.fai.ssd.user;

import com.fai.ssd.config.AppProperties;
import java.time.Clock;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** Creates the first administrator on an empty database, from ADMIN_USERNAME and ADMIN_PASSWORD. */
@Slf4j
@Component
@Profile("!demo")
@RequiredArgsConstructor
class BootstrapAdmin implements ApplicationRunner {
    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final AppProperties properties;
    private final Clock clock;

    @Override
    public void run(ApplicationArguments args) {
        if (users.count() > 0) {
            return;
        }
        String password = properties.bootstrapAdmin().password();
        if (password == null || password.length() < 10) {
            log.warn("No accounts exist. Set ADMIN_PASSWORD (at least 10 characters) and restart to create the first administrator.");
            return;
        }
        AppUser admin = new AppUser();
        admin.setUsername(properties.bootstrapAdmin().username());
        admin.setDisplayName("System Administrator");
        admin.setRole(Role.ADMIN);
        admin.setPasswordHash(passwords.encode(password));
        admin.setCreatedAt(clock.instant());
        users.save(admin);
        log.info("Created the first administrator account '{}'.", admin.getUsername());
    }
}
