package com.fai.ssd.reference;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** Code name of a roving guard or unit, as used on the radio. */
@Entity
@Getter
@Setter
public class GuardCode {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    private boolean active = true;
    private int sortOrder;
}
