#!/usr/bin/env python3
"""Builds frontend/public/basemap/filinvest-city.json, the self-hosted base map.

The map is served by this application so that no third-party tile server ever
learns which incident locations are being viewed.

Source: Overture Maps Foundation open data (derived from OpenStreetMap, ODbL).
Commercial lot outlines, and which blocks belong to Spectrum, Palms and Northgate,
come from Strat-Innov/Filinvest-Comm-Lots-Properties-Explorer (names and shapes only;
no prices or availability are copied).

Usage:  pip install pyarrow shapely
        python build_basemap.py --release 2026-12-16.0 --lots PATH_TO_LOTS_REPO [--cache DIR]

The estate outline and district areas below are WORKING APPROXIMATIONS and must
be confirmed by FAI-SSD before the live pilot.
"""
import argparse
import json
import os
import re
from pathlib import Path

import shapely
from shapely.geometry import MultiPoint, Point, Polygon, box, shape

WEST, SOUTH, EAST, NORTH = 121.0270, 14.4035, 121.0515, 14.4325
SCALE = 1e6  # coordinates are stored as integer micro-degrees from (WEST, SOUTH)
AREA = 1.19e10  # square metres per square degree at this latitude
OUTPUT = Path(__file__).resolve().parents[2] / "frontend/public/basemap/filinvest-city.json"

# Must match the zone names seeded in the V2 database migration.
DISTRICTS = {
    "Northgate Cyberzone": (121.0390, 14.4248),
    "Civic Drive / Westgate": (121.0350, 14.4222),
    "Spectrum Midway": (121.0367, 14.4176),
    "Palm Promenade": (121.0331, 14.4162),
    "Corporate Woods": (121.0385, 14.4108),
    "Festival Mall Perimeter": (121.0407, 14.4170),
    "South Station Terminal": (121.0434, 14.4212),
}
ESTATE = Polygon([
    (121.0368, 14.4262), (121.0382, 14.4264), (121.0384, 14.4280), (121.0404, 14.4280),
    (121.0413, 14.4262), (121.0413, 14.4230), (121.0449, 14.4229), (121.0451, 14.4190),
    (121.0451, 14.4150), (121.0446, 14.4135), (121.0430, 14.4113), (121.0424, 14.4098),
    (121.0415, 14.4088), (121.0388, 14.4086), (121.0375, 14.4092), (121.0366, 14.4110),
    (121.0338, 14.4121), (121.0330, 14.4140), (121.0327, 14.4165), (121.0324, 14.4196),
    (121.0333, 14.4212), (121.0322, 14.4235), (121.0337, 14.4240), (121.0366, 14.4229),
])
ROAD_CLASSES = {
    "motorway": "x", "trunk": "x", "primary": "a", "secondary": "a", "tertiary": "b",
    "residential": "c", "unclassified": "c", "living_street": "c",
    "service": "s", "pedestrian": "f", "footway": "f", "path": "f", "steps": "f",
}


def download(release, kind, theme):
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    import pyarrow.fs as fs

    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2",
                         proxy_options=os.environ.get("HTTPS_PROXY"),
                         tls_ca_file_path=os.environ.get("SSL_CERT_FILE"))
    data = ds.dataset(f"overturemaps-us-west-2/release/{release}/theme={theme}/type={kind}/",
                      filesystem=s3, format="parquet")
    where = ((pc.field("bbox", "xmin") < EAST) & (pc.field("bbox", "xmax") > WEST)
             & (pc.field("bbox", "ymin") < NORTH) & (pc.field("bbox", "ymax") > SOUTH))
    columns = [c for c in ("geometry", "names", "subtype", "class", "height", "num_floors")
               if c in data.schema.names]
    features = []
    for row in data.to_table(filter=where, columns=columns).to_pylist():
        geometry = json.loads(shapely.to_geojson(shapely.from_wkb(row.pop("geometry"))))
        row["name"] = (row.pop("names", None) or {}).get("primary")
        features.append({"type": "Feature", "properties": row, "geometry": geometry})
    return features


def load(args, kind, theme):
    cached = Path(args.cache) / f"{kind}.json" if args.cache else None
    if cached and cached.exists():
        return json.loads(cached.read_text())["features"]
    features = download(args.release, kind, theme)
    if cached:
        cached.write_text(json.dumps({"features": features}))
    return features


def flat(coords):
    out = []
    for x, y in ((c[0], c[1]) for c in coords):
        out += [round((x - WEST) * SCALE), round((y - SOUTH) * SCALE)]
    return out


def parts(geometry, kind):
    return [g for g in getattr(geometry, "geoms", [geometry]) if g.geom_type == kind and not g.is_empty]


def build_districts(segments):
    """Two ring roads define the core; what remains goes to the nearest district centre.

    Festival Mall is everything inside Corporate Avenue / Civic Drive. Spectrum is the belt
    between that ring and Filinvest Avenue, matching the block names in the lots explorer.
    """
    def hull(names, window):
        lines = [shape(s["geometry"]).intersection(window) for s in segments
                 if s["properties"]["name"] in names]
        return shapely.unary_union(lines).convex_hull.intersection(ESTATE)

    festival = hull(("Corporate Avenue", "Civic Drive"), box(121.0375, 14.4134, 121.0440, 14.4200))
    spectrum = hull(("Filinvest Avenue", "Spectrum Midway", "Bridgeway Avenue"),
                    box(121.0330, 14.4119, 121.0396, 14.4216)).difference(festival)
    core = {"Festival Mall Perimeter": festival, "Spectrum Midway": spectrum}
    outer = {n: c for n, c in DISTRICTS.items() if n not in core}
    rest = ESTATE.difference(shapely.unary_union([festival, spectrum]))
    cells = shapely.voronoi_polygons(MultiPoint(list(outer.values())), extend_to=ESTATE).geoms

    result = {}
    for name in DISTRICTS:
        area = core.get(name)
        if area is None:
            area = next(c for c in cells if c.contains(Point(outer[name]))).intersection(rest)
        result[name] = max(parts(area, "Polygon"), key=lambda p: p.area)
    return result


def lot_name(key):
    """fc-spectrum-Blk-24-Lot-2-E -> Blk 24 Lot 2-E; fc-palms-2-B-7 -> Blk 13 Lot 2-B-7."""
    found = re.search(r"blk-?(\d+)-l(?:ot-)?(.+)$", key, re.IGNORECASE)
    if found:
        return f"Blk {found[1]} Lot {found[2]}"
    return "Blk 13 Lot " + key.removeprefix("fc-palms-")


def load_lots(repo):
    """Lot outlines by display name; where two entries claim the same ground the first one wins."""
    raw = json.loads((Path(repo) / "src/lotCoordinates.json").read_text())
    lots, taken = [], []
    for key, ring in raw.items():
        if not key.startswith("fc-") or key.endswith("-Alt") or len(ring) < 3:
            continue
        shape_ = Polygon([(lng, lat) for lat, lng in ring]).buffer(0)
        if any(shape_.intersection(t).area > 0.3 * min(shape_.area, t.area) for t in taken):
            print("  skipped overlapping lot", key)
            continue
        taken.append(shape_)
        lots.append({"n": lot_name(key), "p": flat(shape_.exterior.coords)})
    return lots


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--release", default="2026-12-16.0")
    parser.add_argument("--cache", help="directory used to keep raw downloads between runs")
    parser.add_argument("--lots", required=True, help="checkout of Filinvest-Comm-Lots-Properties-Explorer")
    args = parser.parse_args()

    view = box(WEST, SOUTH, EAST, NORTH)
    segments = load(args, "segment", "transportation")
    districts = build_districts(segments)
    names = list(districts)

    def district_of(point):
        return next((i for i, n in enumerate(names) if districts[n].contains(point)), -1)

    roads = []
    for s in segments:
        p, g = s["properties"], shape(s["geometry"])
        if p["subtype"] not in ("road", "rail"):
            continue
        code = "r" if p["subtype"] == "rail" else ROAD_CLASSES.get(p["class"])
        if not code:
            continue
        for line in parts(g.simplify(4e-6).intersection(view), "LineString"):
            if code == "f" and not line.intersects(ESTATE):
                continue
            road = {"c": code, "p": flat(line.coords)}
            if p["name"]:
                road["n"] = p["name"]
            roads.append(road)

    buildings = []
    for b in load(args, "building", "buildings"):
        p, g = b["properties"], shape(b["geometry"])
        for poly in parts(g, "Polygon"):
            if not view.contains(poly.centroid):
                continue
            district = district_of(poly.centroid)
            area = poly.area * AREA
            if area < (25 if district >= 0 else 60):
                continue
            height = p.get("height") or (p.get("num_floors") or 0) * 3.5 or min(6 + area / 250, 22)
            item = {"p": flat(poly.simplify(6e-6).exterior.coords), "d": district, "h": round(height)}
            if p["name"]:
                item["n"] = p["name"]
            buildings.append(item)

    def surfaces(features, keep):
        out = []
        for f in features:
            if not keep(f["properties"]):
                continue
            g = shape(f["geometry"])
            if not g.is_valid or g.area * AREA > 3e7:
                continue
            for poly in parts(g.intersection(view), "Polygon"):
                item = {"p": flat(poly.simplify(5e-6).exterior.coords)}
                if f["properties"]["name"]:
                    item["n"] = f["properties"]["name"]
                out.append(item)
        return out

    green = surfaces(load(args, "land_use", "base"),
                     lambda p: p["subtype"] in ("park", "recreation", "golf", "horticulture", "managed"))
    water = surfaces(load(args, "water", "base"), lambda p: True)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps({
        "source": f"Overture Maps {args.release}, (c) OpenStreetMap contributors",
        "origin": [WEST, SOUTH], "extent": [WEST, SOUTH, EAST, NORTH], "scale": SCALE,
        "estate": flat(ESTATE.exterior.coords),
        "districts": [{"name": n, "centre": list(DISTRICTS[n]), "p": flat(districts[n].exterior.coords)}
                      for n in names],
        "lots": load_lots(args.lots), "green": green, "water": water, "roads": roads, "buildings": buildings,
    }, separators=(",", ":"), ensure_ascii=False))
    print(f"{OUTPUT.name}: {OUTPUT.stat().st_size // 1024} KiB, {len(roads)} roads, "
          f"{len(buildings)} buildings, {len(green)} green, {len(water)} water")


if __name__ == "__main__":
    main()
