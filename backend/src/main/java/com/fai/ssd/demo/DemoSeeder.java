package com.fai.ssd.demo;

import com.fai.ssd.attachment.Attachment;
import com.fai.ssd.attachment.AttachmentRepository;
import com.fai.ssd.attachment.AttachmentService;
import com.fai.ssd.incident.*;
import com.fai.ssd.notification.DeliveryStatus;
import com.fai.ssd.notification.EscalationMatrix;
import com.fai.ssd.notification.Notification;
import com.fai.ssd.notification.NotificationRepository;
import com.fai.ssd.notification.Trigger;
import com.fai.ssd.reference.Category;
import com.fai.ssd.reference.CategoryRepository;
import com.fai.ssd.reference.Zone;
import com.fai.ssd.reference.ZoneRepository;
import com.fai.ssd.user.AppUser;
import com.fai.ssd.user.Role;
import com.fai.ssd.user.UserRepository;
import java.awt.Color;
import java.awt.Font;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import javax.imageio.ImageIO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Fills the in-memory demo database with fictional incidents, dated relative to today. */
@Slf4j
@Component
@Profile("demo")
@RequiredArgsConstructor
class DemoSeeder implements ApplicationRunner {

    static final String PASSWORD = "FilinvestDemo1";
    private static final String[] GUARD_CODES = {"Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hawk"};
    private static final String AGENCY = "Mahugani Security Agency";

    private final UserRepository users;
    private final CategoryRepository categories;
    private final ZoneRepository zones;
    private final IncidentRepository incidents;
    private final IncidentEventRepository events;
    private final AttachmentRepository attachments;
    private final AttachmentService attachmentService;
    private final NotificationRepository notifications;
    private final EscalationMatrix escalation;
    private final PasswordEncoder passwords;
    private final JdbcClient jdbc;
    private final Clock clock;

    private record Row(double daysAgo, String category, String subcategory, String zone, double lat, double lng,
                       String place, String description, String action, Severity severity, IncidentStatus status,
                       int reviewMinutes, Channel channel, String guard, RecordStatus record) {
        static Row parse(String line) {
            String[] c = line.split("\\|", -1);
            return new Row(Double.parseDouble(c[0]), c[2], c[3], c[4], Double.parseDouble(c[5]), Double.parseDouble(c[6]),
                    c[7], c[8], c[9], c[10].isEmpty() ? null : Severity.valueOf(c[10]), IncidentStatus.valueOf(c[11]),
                    c[12].isEmpty() ? 0 : Integer.parseInt(c[12]), Channel.valueOf(c[13]), c[14], RecordStatus.valueOf(c[15]));
        }
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws Exception {
        if (users.count() > 0) {
            return;
        }
        String hash = passwords.encode(PASSWORD);
        AppUser guard = user(hash, "guard", "SG R. Mendoza", Role.GUARD, AGENCY, null, false);
        AppUser comcen = user(hash, "comcen", "ComCen Operator 1", Role.COMCEN, null, null, false);
        AppUser ssd = user(hash, "ssd", "FAI-SSD Supervisor", Role.SSD, null, "SUPERVISOR", false);
        user(hash, "manager", "FAI-SSD Manager", Role.SSD, null, "MANAGER", false);
        user(hash, "gm", "Filinvest City GM", Role.MANAGEMENT, null, "FC_GM", true);
        user(hash, "executive", "Executive Viewer", Role.MANAGEMENT, null, null, false);
        user(hash, "dpo", "Data Privacy Officer", Role.AUDITOR, null, null, false);
        user(hash, "admin", "IT Administrator", Role.ADMIN, null, null, false);

        Map<String, Category> categoryByName = categories.findAll().stream().collect(Collectors.toMap(Category::getName, c -> c));
        Map<String, Zone> zoneByName = zones.findAll().stream().collect(Collectors.toMap(Zone::getName, z -> z));
        List<Row> rows = new ClassPathResource("demo-incidents.csv").getContentAsString(StandardCharsets.UTF_8).lines()
                .filter(l -> !l.isBlank() && !l.startsWith("#")).map(Row::parse)
                .sorted(Comparator.comparingDouble(Row::daysAgo).reversed()).toList();

        Map<Integer, Integer> counters = new HashMap<>();
        Instant now = clock.instant();
        for (Row row : rows) {
            seed(row, now, counters, categoryByName.get(row.category()), zoneByName.get(row.zone()),
                    row.channel() == Channel.COMCEN_HOTLINE ? comcen : guard, comcen, ssd);
        }
        counters.forEach((year, value) -> jdbc.sql("insert into icn_counter (icn_year, last_value) values (?, ?)")
                .params(year, value).update());
        log.info("Demo data ready. Accounts: guard, comcen, ssd, manager, gm, executive, dpo, admin. Password: {}", PASSWORD);
    }

    private void seed(Row row, Instant now, Map<Integer, Integer> counters, Category category, Zone zone,
                      AppUser reporter, AppUser comcen, AppUser ssd) throws Exception {
        Instant occurred = now.minusSeconds((long) (row.daysAgo() * 86_400));
        Instant submitted = occurred.plus(Duration.ofMinutes(6));
        int year = submitted.atZone(clock.getZone()).getYear();
        String icn = "ICN-%d-%04d".formatted(year, counters.merge(year, 1, Integer::sum));
        boolean hotline = row.channel() == Channel.COMCEN_HOTLINE;

        Incident i = new Incident();
        i.setIcn(icn);
        i.setSubmissionKey(UUID.randomUUID().toString());
        i.setRecordStatus(row.record());
        i.setStatus(row.status());
        i.setChannel(row.channel());
        i.setCategory(category);
        i.setSubcategory(row.subcategory());
        i.setSeverity(row.severity());
        i.setGuardCode(GUARD_CODES[Math.floorMod(row.guard().hashCode(), GUARD_CODES.length)]);
        i.setZone(zone);
        i.setDutyGuardName(row.guard());
        i.setEmployer(AGENCY);
        i.setCallerName(hotline ? "Estate Facilities caller" : null);
        i.setCallerDepartment(hotline ? "Facilities" : null);
        i.setOccurredAt(occurred);
        i.setLocationText(row.place());
        i.setLatitude(row.lat());
        i.setLongitude(row.lng());
        i.setLocationConfidence(hotline ? LocationConfidence.APPROXIMATE : LocationConfidence.EXACT);
        i.setLocationSource(LocationSource.MAP_PIN);
        if (row.severity() == null && !hotline) {
            // Field reports reach ComCen without a pin or subcategory.
            i.setSubcategory(null);
            i.setLatitude(null);
            i.setLongitude(null);
            i.setLocationConfidence(LocationConfidence.DISTRICT_ONLY);
            i.setLocationSource(LocationSource.DISTRICT);
        }
        i.setDescription(row.description());
        i.setSuspect("Not known");
        i.setVictim("Not known");
        i.setWitness("Not known");
        i.setResponders("Roving patrol");
        i.setActionTaken(row.action());
        i.setSubmittedAt(submitted);
        i.setSubmittedBy(reporter);
        i.setUpdatedAt(submitted);
        incidents.save(i);

        IncidentEvent first = event(i, EventType.SUBMITTED, submitted, reporter, e -> e.setToValue("OPEN"));
        photo(i, first, category, "Scene photo", reporter);

        if (row.record() == RecordStatus.PENDING_CLARIFICATION) {
            i.setClarificationRequest("Is this the same event as the field report from Westgate? Please confirm on the ground.");
            event(i, EventType.CLARIFICATION_REQUESTED, submitted.plusSeconds(240), comcen,
                    e -> e.setNote(i.getClarificationRequest()));
        }
        if (row.severity() == null) {
            return;
        }
        Instant approved = submitted.plus(Duration.ofMinutes(row.reviewMinutes()));
        IncidentEvent approval = event(i, EventType.APPROVED, approved, comcen, e -> {
            e.setToValue(row.severity().name());
            e.setNote("Verified with ground security.");
        });
        i.setApprovedAt(approved);
        i.setApprovalShift(approval.getShift());
        i.setSignificant(row.severity() == Severity.HIGH || row.severity() == Severity.CRITICAL);
        i.setReviewerRemarks("Verified with ground security.");
        for (EscalationMatrix.Group group : escalation.groupsFor(row.severity())) {
            alert(i, group, approved, ssd);
        }
        if (row.status() == IncidentStatus.PENDING) {
            i.setActionOwner("Estate Engineering");
            i.setDueDate(LocalDate.now(clock).plusDays(row.daysAgo() > 20 ? -6 : 3));
        }
        if (row.status() != IncidentStatus.OPEN) {
            Instant updated = approved.plus(Duration.ofMinutes(Math.min(95, (long) (row.daysAgo() * 60))));
            if (row.status() == IncidentStatus.TURNED_OVER_PNP) {
                i.setReferralAgency("PNP Alabang PCP");
                i.setReferralReference("Blotter entry on file");
            }
            IncidentEvent update = event(i, EventType.STATUS_UPDATED, updated, comcen, e -> {
                e.setFromValue("OPEN");
                e.setToValue(row.status().name());
                e.setNote("Updated after confirmation from the responding unit.");
            });
            photo(i, update, category, "Supporting evidence", comcen);
            if (row.record() == RecordStatus.CLOSED) {
                Instant closed = updated.plus(Duration.ofHours(20));
                IncidentEvent closure = event(i, EventType.CLOSED, closed, ssd, e -> e.setNote("No outstanding action."));
                i.setClosedAt(closed);
                i.setClosureBasis("No outstanding action.");
                photo(i, closure, category, "Closure evidence", ssd);
            }
        }
    }

    private AppUser user(String hash, String username, String name, Role role, String employer, String group, boolean cases) {
        AppUser u = new AppUser();
        u.setUsername(username);
        u.setPasswordHash(hash);
        u.setDisplayName(name);
        u.setRole(role);
        u.setEmployer(employer);
        u.setNotificationGroup(group);
        u.setCaseAccess(cases);
        u.setMustChangePassword(false);
        u.setCreatedAt(clock.instant());
        return users.save(u);
    }

    private IncidentEvent event(Incident i, EventType type, Instant at, AppUser actor, Consumer<IncidentEvent> details) {
        IncidentEvent e = new IncidentEvent();
        e.setIncidentId(i.getId());
        e.setType(type);
        e.setAt(at);
        e.setActorId(actor.getId());
        e.setActorName(actor.getDisplayName());
        if (actor.getRole() == Role.COMCEN) {
            int hour = at.atZone(clock.getZone()).getHour();
            e.setShift(hour >= 6 && hour < 18 ? Shift.DAY : Shift.NIGHT);
        }
        details.accept(e);
        i.setUpdatedAt(at);
        return events.save(e);
    }

    private void alert(Incident i, EscalationMatrix.Group group, Instant at, AppUser by) {
        Notification n = new Notification();
        n.setIncident(i);
        n.setTrigger(Trigger.APPROVAL);
        n.setSeverity(i.getSeverity());
        n.setGroupCode(group.code());
        n.setRecipients(group.emails());
        n.setSubject("[%s] %s - %s".formatted(i.getSeverity(), i.getIcn(), i.getCategory().getName()));
        n.setBody("Demo alert");
        n.setDeliveryStatus(DeliveryStatus.MAIL_DISABLED);
        n.setCreatedAt(at);
        if (i.getStatus() != IncidentStatus.OPEN) {
            n.setAcknowledgedAt(at.plusSeconds(150));
            n.setAcknowledgedBy(by.getDisplayName());
        }
        notifications.save(n);
    }

    /** Draws a plainly labelled sample image, so that evidence previews can be tried without real photographs. */
    private void photo(Incident i, IncidentEvent event, Category category, String title, AppUser by) throws Exception {
        byte[] bytes = draw(i, category, title);
        String key = i.getIcn() + "/" + UUID.randomUUID();
        Path target = attachmentService.resolve(key);
        Files.createDirectories(target.getParent());
        Files.write(target, bytes);

        Attachment a = new Attachment();
        a.setIncidentId(i.getId());
        a.setEventId(event.getId());
        a.setOriginalName(title.replace(' ', '_') + ".jpg");
        a.setContentType("image/jpeg");
        a.setSizeBytes(bytes.length);
        a.setSha256(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)));
        a.setStorageKey(key);
        a.setUploadedAt(event.getAt());
        a.setCustodian(by.getDisplayName());
        attachments.save(a);
    }

    private static byte[] draw(Incident i, Category category, String title) throws IOException {
        BufferedImage image = new BufferedImage(960, 540, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setPaint(new GradientPaint(0, 0, new Color(0x1B3350), 0, 540, new Color(0x8FA9BC)));
        g.fillRect(0, 0, 960, 540);
        long seed = i.getIcn().hashCode() * 31L + title.hashCode();
        var random = new java.util.Random(seed);
        for (int x = -20; x < 960; ) {
            int width = 60 + random.nextInt(90);
            int height = 120 + random.nextInt(240);
            int shade = 40 + random.nextInt(50);
            g.setColor(new Color(shade, shade + 14, shade + 30));
            g.fillRect(x, 430 - height, width, height);
            g.setColor(new Color(0xF2, 0xD4, 0x8A, 150));
            for (int wy = 445 - height; wy < 415; wy += 24) {
                for (int wx = x + 10; wx < x + width - 14; wx += 20) {
                    if (random.nextInt(3) == 0) {
                        g.fillRect(wx, wy, 9, 12);
                    }
                }
            }
            x += width + 6;
        }
        g.setColor(new Color(0x39434E));
        g.fillRect(0, 430, 960, 110);
        g.setColor(Color.decode(category.getColor()));
        g.fillRect(0, 500, 960, 40);
        g.setColor(Color.WHITE);
        g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 20));
        g.drawString("SAMPLE IMAGE - " + title + " - " + i.getIcn(), 24, 527);
        g.dispose();
        var out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        return out.toByteArray();
    }
}
