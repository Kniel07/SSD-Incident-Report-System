package com.fai.ssd.user;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "app_user")
@Getter
@Setter
public class AppUser {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String username;
    private String passwordHash;
    private String displayName;
    @Enumerated(EnumType.STRING)
    private Role role;
    private String employer;
    private String notificationGroup;
    private boolean caseAccess;
    private boolean enabled = true;
    private boolean mustChangePassword = true;
    private int failedAttempts;
    private Instant lockedUntil;
    private Instant createdAt;
}
