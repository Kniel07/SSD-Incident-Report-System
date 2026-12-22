package com.fai.ssd.incident;

import com.fai.ssd.attachment.Attachment;
import com.fai.ssd.attachment.AttachmentService;
import com.fai.ssd.report.AccessLog;
import com.fai.ssd.user.CurrentUser;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/incidents")
@RequiredArgsConstructor
class IncidentController {

    private static final String REPORTERS = "hasAnyRole('GUARD','COMCEN')";
    private static final String COMCEN = "hasRole('COMCEN')";
    private static final String CASE_TEAM = "hasAnyRole('COMCEN','SSD')";
    private static final String CLOSERS = "hasRole('SSD')";
    private static final String CASE_READERS = "principal.caseAccess()";
    /** Types a browser may show in place. Everything else is always downloaded. */
    private static final Set<String> INLINE = Set.of("image/jpeg", "image/png", "image/webp", "image/gif",
            "video/mp4", "video/webm", "application/pdf");

    private final IncidentService service;
    private final IncidentQueries queries;
    private final AttachmentService attachments;
    private final ReviewMarks reviews;
    private final AccessLog accessLog;

    // ---------------------------------------------------------------- reading

    @GetMapping
    @PreAuthorize(CASE_READERS)
    IncidentViews.PageView search(@ModelAttribute IncidentQueries.Filter filter,
                                  @RequestParam(defaultValue = "0") int page,
                                  @RequestParam(defaultValue = "25") int size) {
        return queries.search(filter, page, size);
    }

    @GetMapping("/queue")
    @PreAuthorize(CASE_TEAM)
    List<IncidentViews.Summary> queue() {
        return queries.queue();
    }

    @GetMapping("/mine")
    @PreAuthorize(REPORTERS)
    List<IncidentViews.Summary> mine(@AuthenticationPrincipal CurrentUser user) {
        return queries.submittedBy(user);
    }

    @GetMapping("/{icn}")
    IncidentViews.Detail detail(@PathVariable String icn, @AuthenticationPrincipal CurrentUser user) {
        IncidentViews.Detail detail = queries.detail(icn, user);
        accessLog.record(user.username(), "CASE_VIEWED", icn);
        return detail;
    }

    @GetMapping("/{icn}/attachments/{id}")
    ResponseEntity<Resource> download(@PathVariable String icn, @PathVariable Long id,
                                      @RequestParam(defaultValue = "false") boolean inline,
                                      @AuthenticationPrincipal CurrentUser user) {
        Attachment a = queries.attachment(icn, id, user);
        accessLog.record(user.username(), inline ? "EVIDENCE_VIEWED" : "EVIDENCE_DOWNLOADED",
                icn + " " + a.getOriginalName());
        boolean show = inline && INLINE.contains(a.getContentType());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(a.getContentType()))
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, (show ? ContentDisposition.inline() : ContentDisposition.attachment())
                        .filename(a.getOriginalName(), StandardCharsets.UTF_8).build().toString())
                .body(new FileSystemResource(attachments.resolve(a.getStorageKey())));
    }

    // ---------------------------------------------------------------- intake and review

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize(REPORTERS)
    IncidentViews.Receipt submit(@Valid @RequestPart("data") IncidentRequests.Submission data,
                                 @RequestPart(value = "files", required = false) List<MultipartFile> files,
                                 @AuthenticationPrincipal CurrentUser user) {
        return service.submit(data, files, user);
    }

    @PostMapping("/{icn}/immediate-alert")
    @PreAuthorize(COMCEN)
    IncidentViews.Detail alert(@PathVariable String icn, @Valid @RequestBody IncidentRequests.Alert body,
                               @AuthenticationPrincipal CurrentUser user) {
        service.alertImmediately(icn, body.severity(), user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/approve")
    @PreAuthorize(COMCEN)
    IncidentViews.Detail approve(@PathVariable String icn, @Valid @RequestBody IncidentRequests.Approval body,
                                 @AuthenticationPrincipal CurrentUser user) {
        service.approve(icn, body, user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/clarification")
    @PreAuthorize(COMCEN)
    IncidentViews.Detail clarify(@PathVariable String icn, @Valid @RequestBody IncidentRequests.Reason body,
                                 @AuthenticationPrincipal CurrentUser user) {
        service.requestClarification(icn, body.reason(), user);
        return queries.detail(icn, user);
    }

    @PostMapping(value = "/{icn}/clarification-answer", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(REPORTERS)
    IncidentViews.Detail answer(@PathVariable String icn, @Valid @RequestPart("data") IncidentRequests.Text data,
                                @RequestPart(value = "files", required = false) List<MultipartFile> files,
                                @AuthenticationPrincipal CurrentUser user) {
        service.answerClarification(icn, data.text(), files, user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/duplicate")
    @PreAuthorize(COMCEN)
    IncidentViews.Detail duplicate(@PathVariable String icn, @Valid @RequestBody IncidentRequests.Duplicate body,
                                   @AuthenticationPrincipal CurrentUser user) {
        service.markDuplicate(icn, body, user);
        return queries.detail(icn, user);
    }

    // ---------------------------------------------------------------- case management

    @PostMapping(value = "/{icn}/status", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(CASE_TEAM)
    IncidentViews.Detail status(@PathVariable String icn, @Valid @RequestPart("data") IncidentRequests.StatusUpdate data,
                                @RequestPart(value = "files", required = false) List<MultipartFile> files,
                                @AuthenticationPrincipal CurrentUser user) {
        service.updateStatus(icn, data, files, user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/severity")
    @PreAuthorize(COMCEN)
    IncidentViews.Detail severity(@PathVariable String icn, @Valid @RequestBody IncidentRequests.SeverityRevision body,
                                  @AuthenticationPrincipal CurrentUser user) {
        service.reviseSeverity(icn, body, user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/correction")
    @PreAuthorize(CASE_TEAM)
    IncidentViews.Detail correct(@PathVariable String icn, @Valid @RequestBody IncidentRequests.Correction body,
                                 @AuthenticationPrincipal CurrentUser user) {
        service.correct(icn, body, user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/follow-up")
    @PreAuthorize(CASE_TEAM)
    IncidentViews.Detail followUp(@PathVariable String icn, @Valid @RequestBody IncidentRequests.FollowUp body,
                                  @AuthenticationPrincipal CurrentUser user) {
        service.setFollowUp(icn, body, user);
        return queries.detail(icn, user);
    }

    @PostMapping(value = "/{icn}/notes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(CASE_TEAM)
    IncidentViews.Detail note(@PathVariable String icn, @Valid @RequestPart("data") IncidentRequests.Text data,
                              @RequestPart(value = "files", required = false) List<MultipartFile> files,
                              @AuthenticationPrincipal CurrentUser user) {
        service.addNote(icn, data.text(), files, user);
        return queries.detail(icn, user);
    }

    @PostMapping(value = "/{icn}/close", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(CLOSERS)
    IncidentViews.Detail close(@PathVariable String icn, @Valid @RequestPart("data") IncidentRequests.Text data,
                               @RequestPart(value = "files", required = false) List<MultipartFile> files,
                               @AuthenticationPrincipal CurrentUser user) {
        service.close(icn, data.text(), files, user);
        return queries.detail(icn, user);
    }

    @PostMapping("/{icn}/reopen")
    @PreAuthorize(CLOSERS)
    IncidentViews.Detail reopen(@PathVariable String icn, @Valid @RequestBody IncidentRequests.Reason body,
                                @AuthenticationPrincipal CurrentUser user) {
        service.reopen(icn, body.reason(), user);
        return queries.detail(icn, user);
    }

    @PutMapping("/{icn}/reviewed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize(CASE_READERS)
    void markReviewed(@PathVariable String icn, @AuthenticationPrincipal CurrentUser user) {
        reviews.set(queries.visible(icn, user).getId(), user.id(), true);
    }

    @DeleteMapping("/{icn}/reviewed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize(CASE_READERS)
    void unmarkReviewed(@PathVariable String icn, @AuthenticationPrincipal CurrentUser user) {
        reviews.set(queries.visible(icn, user).getId(), user.id(), false);
    }
}
