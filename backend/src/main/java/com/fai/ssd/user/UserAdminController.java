package com.fai.ssd.user;

import com.fai.ssd.common.ApiException;
import com.fai.ssd.report.AccessLog;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
class UserAdminController {

    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final AccessLog accessLog;
    private final Clock clock;

    record UserView(Long id, String username, String displayName, Role role, String employer,
                    String notificationGroup, boolean caseAccess, boolean enabled) {
        static UserView of(AppUser u) {
            return new UserView(u.getId(), u.getUsername(), u.getDisplayName(), u.getRole(), u.getEmployer(),
                    u.getNotificationGroup(), u.isCaseAccess(), u.isEnabled());
        }
    }

    record UserRequest(@Pattern(regexp = "[A-Za-z0-9._-]{3,60}", message = "3–60 letters, digits, dot, dash or underscore")
                       @NotNull String username,
                       @NotBlank @Size(max = 120) String displayName,
                       @NotNull Role role,
                       @Size(max = 120) String employer,
                       @Size(max = 30) String notificationGroup,
                       boolean caseAccess,
                       boolean enabled,
                       @Size(min = 10, max = 72, message = "Use 10 to 72 characters") String temporaryPassword) {}

    @GetMapping
    List<UserView> list() {
        return users.findAllByOrderByDisplayName().stream().map(UserView::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    UserView create(@Valid @RequestBody UserRequest body, @AuthenticationPrincipal CurrentUser admin) {
        if (users.existsByUsernameIgnoreCase(body.username())) {
            throw ApiException.conflict("That username is already in use.");
        }
        if (body.temporaryPassword() == null) {
            throw ApiException.badRequest("Set a temporary password for the new account.");
        }
        AppUser user = new AppUser();
        user.setUsername(body.username());
        user.setCreatedAt(clock.instant());
        return save(user, body, admin, "USER_CREATED");
    }

    @PutMapping("/{id}")
    UserView update(@PathVariable Long id, @Valid @RequestBody UserRequest body,
                    @AuthenticationPrincipal CurrentUser admin) {
        AppUser user = users.findById(id).orElseThrow(() -> ApiException.notFound("The account"));
        if (id.equals(admin.id()) && (!body.enabled() || body.role() != Role.ADMIN)) {
            throw ApiException.badRequest("You cannot disable or demote your own account.");
        }
        return save(user, body, admin, "USER_UPDATED");
    }

    private UserView save(AppUser user, UserRequest body, CurrentUser admin, String action) {
        user.setDisplayName(body.displayName().trim());
        user.setRole(body.role());
        user.setEmployer(body.employer());
        user.setNotificationGroup(body.notificationGroup() == null || body.notificationGroup().isBlank()
                ? null : body.notificationGroup());
        user.setCaseAccess(body.caseAccess());
        user.setEnabled(body.enabled());
        if (body.temporaryPassword() != null) {
            user.setPasswordHash(passwords.encode(body.temporaryPassword()));
            user.setMustChangePassword(true);
            user.setLockedUntil(null);
        }
        users.save(user);
        accessLog.record(admin.username(), action, "%s role=%s caseAccess=%s enabled=%s".formatted(
                user.getUsername(), user.getRole(), user.isCaseAccess(), user.isEnabled()));
        return UserView.of(user);
    }
}
