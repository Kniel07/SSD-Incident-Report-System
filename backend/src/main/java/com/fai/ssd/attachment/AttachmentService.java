package com.fai.ssd.attachment;

import com.fai.ssd.common.ApiException;
import com.fai.ssd.config.AppProperties;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

/** Stores evidence on disk with a SHA-256 fingerprint. This is a working copy store, not a forensic vault. */
@Slf4j
@Service
@RequiredArgsConstructor
public class AttachmentService {

    /** The type is decided by extension, never by what the browser claims. */
    private static final Map<String, String> TYPES = Map.ofEntries(
            Map.entry("jpg", "image/jpeg"), Map.entry("jpeg", "image/jpeg"), Map.entry("png", "image/png"),
            Map.entry("webp", "image/webp"), Map.entry("gif", "image/gif"), Map.entry("heic", "image/heic"),
            Map.entry("mp4", "video/mp4"), Map.entry("mov", "video/quicktime"), Map.entry("webm", "video/webm"),
            Map.entry("avi", "video/x-msvideo"), Map.entry("mkv", "video/x-matroska"),
            Map.entry("mp3", "audio/mpeg"), Map.entry("m4a", "audio/mp4"), Map.entry("wav", "audio/wav"),
            Map.entry("pdf", "application/pdf"), Map.entry("txt", "text/plain"), Map.entry("csv", "text/csv"),
            Map.entry("zip", "application/zip"), Map.entry("doc", "application/msword"),
            Map.entry("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            Map.entry("xls", "application/vnd.ms-excel"),
            Map.entry("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));

    private final AttachmentRepository attachments;
    private final AppProperties properties;
    private final Clock clock;

    /** Removes the empty parts browsers send for untouched file inputs, and enforces type and total size. */
    public List<MultipartFile> validate(List<MultipartFile> files) {
        List<MultipartFile> present = files == null ? List.of() : files.stream().filter(f -> !f.isEmpty()).toList();
        long total = present.stream().mapToLong(MultipartFile::getSize).sum();
        if (total > properties.storage().maxSubmissionBytes()) {
            throw new ApiException(HttpStatus.CONTENT_TOO_LARGE,
                    "Attachments may not exceed 1 GB in total per submission.");
        }
        present.forEach(f -> typeOf(cleanName(f)));
        return present;
    }

    public List<MultipartFile> requireEvidence(List<MultipartFile> files) {
        List<MultipartFile> present = validate(files);
        if (present.isEmpty()) {
            throw ApiException.badRequest("Attach supporting evidence. It is mandatory for this update.");
        }
        return present;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void store(List<MultipartFile> files, String icn, Long incidentId, Long eventId, String custodian) {
        for (MultipartFile file : files) {
            String name = cleanName(file);
            String key = icn + "/" + UUID.randomUUID();
            Path target = resolve(key);
            deleteOnRollback(target);

            Attachment attachment = new Attachment();
            attachment.setIncidentId(incidentId);
            attachment.setEventId(eventId);
            attachment.setOriginalName(name);
            attachment.setContentType(typeOf(name));
            attachment.setSizeBytes(file.getSize());
            attachment.setSha256(write(file, target));
            attachment.setStorageKey(key);
            attachment.setUploadedAt(clock.instant());
            attachment.setCustodian(custodian);
            attachments.save(attachment);
        }
    }

    public Path resolve(String storageKey) {
        Path root = properties.storage().path().toAbsolutePath().normalize();
        Path target = root.resolve(storageKey).normalize();
        if (!target.startsWith(root)) {
            throw new IllegalArgumentException("Storage key escapes the attachment folder");
        }
        return target;
    }

    private static String write(MultipartFile file, Path target) {
        try {
            Files.createDirectories(target.getParent());
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new DigestInputStream(file.getInputStream(), digest)) {
                Files.copy(in, target);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void deleteOnRollback(Path target) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    try {
                        Files.deleteIfExists(target);
                    } catch (IOException e) {
                        log.warn("Could not remove {} after a failed save", target, e);
                    }
                }
            }
        });
    }

    private static String cleanName(MultipartFile file) {
        String name = file.getOriginalFilename() == null ? "file" : file.getOriginalFilename();
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
                .replaceAll("[\\p{Cntrl}\"<>|:*?]", "_");
        return name.length() > 200 ? name.substring(name.length() - 200) : name;
    }

    private static String typeOf(String name) {
        String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1).toLowerCase());
        if (type == null) {
            throw ApiException.badRequest("\"%s\" is not an accepted file type. Use photos, video, audio, PDF, Office files or ZIP."
                    .formatted(name));
        }
        return type;
    }
}
