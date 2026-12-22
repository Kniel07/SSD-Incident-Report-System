package com.fai.ssd.incident;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface IncidentRepository extends JpaRepository<Incident, Long>, JpaSpecificationExecutor<Incident> {

    @EntityGraph(attributePaths = {"category", "zone", "postZone", "submittedBy"})
    Optional<Incident> findByIcn(String icn);

    /** Row lock: two operators acting on one report are serialized, and the second sees the first one's result. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from Incident i where i.icn = :icn")
    Optional<Incident> lockByIcn(String icn);

    Optional<Incident> findBySubmissionKey(String submissionKey);

    @EntityGraph(attributePaths = {"category", "zone"})
    List<Incident> findByRecordStatusInOrderBySubmittedAtAsc(Collection<RecordStatus> statuses);

    @EntityGraph(attributePaths = {"category", "zone"})
    List<Incident> findTop100BySubmittedByIdOrderBySubmittedAtDesc(Long userId);

    @EntityGraph(attributePaths = {"category", "zone"})
    List<Incident> findByRecordStatusInAndOccurredAtBetweenOrderByOccurredAtDesc(
            Collection<RecordStatus> statuses, Instant from, Instant to);

    @EntityGraph(attributePaths = {"category", "zone"})
    @Query("""
            select i from Incident i
            where i.id <> :id and i.category.id = :categoryId and i.zone.id = :zoneId
              and i.occurredAt between :from and :to
              and i.recordStatus <> com.fai.ssd.incident.RecordStatus.DUPLICATE
            order by i.submittedAt""")
    List<Incident> findPossibleDuplicates(Long id, Long categoryId, Long zoneId, Instant from, Instant to);

    long countByRecordStatusIn(Collection<RecordStatus> statuses);

    @Override
    @EntityGraph(attributePaths = {"category", "zone"})
    Page<Incident> findAll(Specification<Incident> spec, Pageable pageable);
}
