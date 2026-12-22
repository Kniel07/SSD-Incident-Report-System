package com.fai.ssd.reference;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GuardCodeRepository extends JpaRepository<GuardCode, Long> {
    List<GuardCode> findAllByOrderBySortOrder();
}
