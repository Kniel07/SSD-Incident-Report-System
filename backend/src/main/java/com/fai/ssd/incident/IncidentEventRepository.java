package com.fai.ssd.incident;

import java.util.List;
import org.springframework.data.repository.Repository;

/** Deliberately exposes no update or delete. */
public interface IncidentEventRepository extends Repository<IncidentEvent, Long> {
    IncidentEvent save(IncidentEvent event);

    List<IncidentEvent> findByIncidentIdOrderByIdAsc(Long incidentId);
}
