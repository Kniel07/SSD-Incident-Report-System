package com.fai.ssd.reference;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ZoneRepository extends JpaRepository<Zone, Long> {
    List<Zone> findAllByOrderBySortOrder();
}
