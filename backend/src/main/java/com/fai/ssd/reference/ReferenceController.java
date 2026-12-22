package com.fai.ssd.reference;

import com.fai.ssd.common.ApiException;
import com.fai.ssd.config.AppProperties;
import com.fai.ssd.incident.Severity;
import com.fai.ssd.notification.EscalationMatrix;
import com.fai.ssd.report.AccessLog;
import com.fai.ssd.user.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Controlled vocabulary. Only the IT administrator changes it; items are deactivated, never deleted, so history stays readable. */
@RestController
@RequestMapping("/api/reference")
@RequiredArgsConstructor
class ReferenceController {

    private static final String ADMIN = "hasRole('ADMIN')";

    private final CategoryRepository categories;
    private final ZoneRepository zones;
    private final GuardCodeRepository guardCodes;
    private final EscalationMatrix escalation;
    private final AccessLog accessLog;
    private final AppProperties properties;

    record CategoryView(Long id, String name, String icon, String color, boolean active, List<String> subcategories) {
        static CategoryView of(Category c) {
            return new CategoryView(c.getId(), c.getName(), c.getIcon(), c.getColor(), c.isActive(),
                    c.getSubcategories().stream().filter(Subcategory::isActive).map(Subcategory::getName).toList());
        }
    }

    record ZoneView(Long id, String name, double latitude, double longitude, boolean active) {
        static ZoneView of(Zone z) {
            return new ZoneView(z.getId(), z.getName(), z.getLatitude(), z.getLongitude(), z.isActive());
        }
    }

    record GuardCodeView(Long id, String name, boolean active) {
        static GuardCodeView of(GuardCode g) {
            return new GuardCodeView(g.getId(), g.getName(), g.isActive());
        }
    }

    record Reference(List<CategoryView> categories, List<ZoneView> zones, List<GuardCodeView> guardCodes, Map<Severity, List<String>> escalation,
                     long maxSubmissionBytes, boolean mapEnabled, String baseUrl) {}

    record CategoryRequest(@NotBlank @Size(max = 80) String name,
                           @NotNull @Pattern(regexp = "fa-[a-z0-9-]{1,56}") String icon,
                           @NotNull @Pattern(regexp = "#[0-9A-Fa-f]{6}") String color,
                           boolean active, @NotNull List<@NotBlank @Size(max = 80) String> subcategories) {}

    record ZoneRequest(@NotBlank @Size(max = 80) String name,
                       @DecimalMin("14.40") @DecimalMax("14.44") double latitude,
                       @DecimalMin("121.02") @DecimalMax("121.06") double longitude,
                       boolean active) {}

    record GuardCodeRequest(@NotBlank @Size(max = 80) String name, boolean active) {}

    record GroupRequest(@NotBlank @Size(max = 500)
                        @Pattern(regexp = "[^\\s,@]+@[^\\s,@]+(\\s*,\\s*[^\\s,@]+@[^\\s,@]+)*",
                                message = "Enter one or more e-mail addresses separated by commas") String emails) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Reference all() {
        return new Reference(
                categories.findAllByOrderBySortOrder().stream().map(CategoryView::of).toList(),
                zones.findAllByOrderBySortOrder().stream().map(ZoneView::of).toList(),
                guardCodes.findAllByOrderBySortOrder().stream().map(GuardCodeView::of).toList(),
                escalation.groupNamesBySeverity(),
                properties.storage().maxSubmissionBytes(), properties.map().enabled(), properties.baseUrl());
    }

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize(ADMIN)
    @Transactional
    public CategoryView addCategory(@Valid @RequestBody CategoryRequest body, @AuthenticationPrincipal CurrentUser user) {
        Category category = new Category();
        category.setSortOrder((int) categories.count() + 1);
        return save(category, body, user);
    }

    @PutMapping("/categories/{id}")
    @PreAuthorize(ADMIN)
    @Transactional
    public CategoryView updateCategory(@PathVariable Long id, @Valid @RequestBody CategoryRequest body,
                                       @AuthenticationPrincipal CurrentUser user) {
        return save(categories.findById(id).orElseThrow(() -> ApiException.notFound("The category")), body, user);
    }

    @PostMapping("/zones")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize(ADMIN)
    public ZoneView addZone(@Valid @RequestBody ZoneRequest body, @AuthenticationPrincipal CurrentUser user) {
        Zone zone = new Zone();
        zone.setSortOrder((int) zones.count() + 1);
        return save(zone, body, user);
    }

    @PutMapping("/zones/{id}")
    @PreAuthorize(ADMIN)
    public ZoneView updateZone(@PathVariable Long id, @Valid @RequestBody ZoneRequest body,
                               @AuthenticationPrincipal CurrentUser user) {
        return save(zones.findById(id).orElseThrow(() -> ApiException.notFound("The location")), body, user);
    }

    @PostMapping("/guard-codes")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize(ADMIN)
    public GuardCodeView addGuardCode(@Valid @RequestBody GuardCodeRequest body, @AuthenticationPrincipal CurrentUser user) {
        GuardCode code = new GuardCode();
        code.setSortOrder((int) guardCodes.count() + 1);
        return save(code, body, user);
    }

    @PutMapping("/guard-codes/{id}")
    @PreAuthorize(ADMIN)
    public GuardCodeView updateGuardCode(@PathVariable Long id, @Valid @RequestBody GuardCodeRequest body,
                                         @AuthenticationPrincipal CurrentUser user) {
        return save(guardCodes.findById(id).orElseThrow(() -> ApiException.notFound("The code name")), body, user);
    }

    @GetMapping("/notification-groups")
    @PreAuthorize(ADMIN)
    public List<EscalationMatrix.Group> groups() {
        return escalation.groups();
    }

    @PutMapping("/notification-groups/{code}")
    @PreAuthorize(ADMIN)
    public void updateGroup(@PathVariable String code, @Valid @RequestBody GroupRequest body,
                            @AuthenticationPrincipal CurrentUser user) {
        if (!escalation.updateEmails(code, body.emails())) {
            throw ApiException.notFound("The notification group");
        }
        accessLog.record(user.username(), "RECIPIENTS_CHANGED", code + " → " + body.emails());
    }

    private CategoryView save(Category category, CategoryRequest body, CurrentUser user) {
        category.setName(body.name().trim());
        category.setIcon(body.icon());
        category.setColor(body.color());
        category.setActive(body.active());
        category.getSubcategories().forEach(s -> s.setActive(body.subcategories().contains(s.getName())));
        body.subcategories().stream().distinct()
                .filter(name -> category.getSubcategories().stream().noneMatch(s -> s.getName().equals(name)))
                .forEach(name -> {
                    Subcategory sub = new Subcategory();
                    sub.setCategory(category);
                    sub.setName(name);
                    category.getSubcategories().add(sub);
                });
        categories.saveAndFlush(category);
        accessLog.record(user.username(), "CATEGORY_CHANGED", category.getName() + " active=" + category.isActive());
        return CategoryView.of(category);
    }

    private GuardCodeView save(GuardCode code, GuardCodeRequest body, CurrentUser user) {
        code.setName(body.name().trim());
        code.setActive(body.active());
        guardCodes.saveAndFlush(code);
        accessLog.record(user.username(), "GUARD_CODE_CHANGED", code.getName() + " active=" + code.isActive());
        return GuardCodeView.of(code);
    }

    private ZoneView save(Zone zone, ZoneRequest body, CurrentUser user) {
        zone.setName(body.name().trim());
        zone.setLatitude(body.latitude());
        zone.setLongitude(body.longitude());
        zone.setActive(body.active());
        zones.saveAndFlush(zone);
        accessLog.record(user.username(), "LOCATION_CHANGED", zone.getName() + " active=" + zone.isActive());
        return ZoneView.of(zone);
    }
}
