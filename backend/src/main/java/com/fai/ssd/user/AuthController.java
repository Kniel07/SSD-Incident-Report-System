package com.fai.ssd.user;

import com.fai.ssd.common.ApiException;
import com.fai.ssd.report.AccessLog;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
class AuthController {

    private static final int MAX_FAILURES = 5;
    private static final Duration LOCKOUT = Duration.ofMinutes(15);
    /** Compared against when the username is unknown, so both cases take the same time. */
    private static final String DUMMY_HASH = "$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";

    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final SecurityContextRepository contexts;
    private final AccessLog accessLog;
    private final Clock clock;

    record LoginRequest(@NotBlank String username, @NotBlank String password) {}

    record PasswordRequest(@NotBlank String current,
                           @NotBlank @Size(min = 10, max = 72, message = "Use 10 to 72 characters") String replacement) {}

    record Session(CurrentUser user) {}

    /** Always 200, so the client can ask "who am I?" and receive its CSRF cookie before signing in. */
    @GetMapping("/session")
    Session session(@AuthenticationPrincipal CurrentUser user) {
        return new Session(user);
    }

    @PostMapping("/login")
    Session login(@Valid @RequestBody LoginRequest body, HttpServletRequest request, HttpServletResponse response) {
        AppUser user = users.findByUsernameIgnoreCase(body.username().trim()).orElse(null);
        boolean matches = passwords.matches(body.password(), user == null ? DUMMY_HASH : user.getPasswordHash());
        Instant now = clock.instant();
        boolean locked = user != null && user.getLockedUntil() != null && user.getLockedUntil().isAfter(now);

        if (user == null || !user.isEnabled() || locked || !matches) {
            if (user != null && !locked && !matches) {
                recordFailure(user, now);
            }
            accessLog.record(body.username().trim(), "LOGIN_FAILED", null);
            throw new ApiException(HttpStatus.UNAUTHORIZED,
                    "Sign-in failed. Check your details; after 5 failed tries the account pauses for 15 minutes.");
        }
        user.setFailedAttempts(0);
        user.setLockedUntil(null);
        users.save(user);

        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(PrincipalRefreshFilter.authenticate(user));
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
        accessLog.record(user.getUsername(), "LOGIN", null);
        return new Session(CurrentUser.of(user));
    }

    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changePassword(@Valid @RequestBody PasswordRequest body, @AuthenticationPrincipal CurrentUser principal) {
        if (principal == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Sign in first.");
        }
        AppUser user = users.findById(principal.id()).orElseThrow();
        if (!passwords.matches(body.current(), user.getPasswordHash())) {
            throw ApiException.badRequest("The current password is not correct.");
        }
        if (body.current().equals(body.replacement())) {
            throw ApiException.badRequest("Choose a password different from the current one.");
        }
        user.setPasswordHash(passwords.encode(body.replacement()));
        user.setMustChangePassword(false);
        users.save(user);
        accessLog.record(user.getUsername(), "PASSWORD_CHANGED", null);
    }

    private void recordFailure(AppUser user, Instant now) {
        user.setFailedAttempts(user.getFailedAttempts() + 1);
        if (user.getFailedAttempts() >= MAX_FAILURES) {
            user.setFailedAttempts(0);
            user.setLockedUntil(now.plus(LOCKOUT));
        }
        users.save(user);
    }
}
