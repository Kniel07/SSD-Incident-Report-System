package com.fai.ssd.user;

import java.io.Serializable;
import java.security.Principal;

/** The signed-in named account, as controllers receive it through {@code @AuthenticationPrincipal}. */
public record CurrentUser(Long id, String username, String displayName, Role role, String employer,
                          String notificationGroup, boolean caseAccess, boolean mustChangePassword)
        implements Principal, Serializable {

    static CurrentUser of(AppUser user) {
        return new CurrentUser(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole(),
                user.getEmployer(), user.getNotificationGroup(), hasCaseAccess(user), user.isMustChangePassword());
    }

    private static boolean hasCaseAccess(AppUser user) {
        return switch (user.getRole()) {
            case COMCEN, SSD -> true;
            case MANAGEMENT, AUDITOR -> user.isCaseAccess();
            case GUARD, ADMIN -> false;
        };
    }

    @Override
    public String getName() {
        return username;
    }
}
