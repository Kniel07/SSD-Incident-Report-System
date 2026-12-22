package com.fai.ssd.attachment;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AttachmentRepository extends JpaRepository<Attachment, Long> {
    List<Attachment> findByIncidentIdOrderByIdAsc(Long incidentId);
}
