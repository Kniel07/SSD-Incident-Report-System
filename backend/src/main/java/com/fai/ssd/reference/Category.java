package com.fai.ssd.reference;

import jakarta.persistence.*;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.Setter;

@Entity
@Getter
@Setter
public class Category {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    private String icon;
    private String color;
    private boolean active = true;
    private int sortOrder;
    @OneToMany(mappedBy = "category", cascade = CascadeType.ALL)
    @OrderBy("name")
    private List<Subcategory> subcategories = new ArrayList<>();
}
