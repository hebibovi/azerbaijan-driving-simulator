"""Offline step 1: pull the Azerbaijan extract of Overture Maps (OSM-derived) from its public S3 bucket.

Usage: python fetch_overture.py OUT_DIR [release]
Only row groups whose bbox statistics intersect the country are downloaded.
"""
import sys, os, time
from urllib.parse import urlparse
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa, pyarrow.parquet as pq, pyarrow.fs as pafs, pyarrow.compute as pc

OUT = sys.argv[1]
REL = sys.argv[2] if len(sys.argv) > 2 else "2026-12-16.0"
BBOX = (44.70, 38.35, 50.75, 41.95)
THEMES = {
    "segment": ("transportation", ["id", "geometry", "bbox", "subtype", "class", "subclass", "names", "connectors",
                                   "road_flags", "level_rules", "speed_limits", "access_restrictions", "road_surface", "width_rules", "sources"]),
    "building": ("buildings", ["id", "geometry", "bbox", "subtype", "class", "height", "num_floors", "names", "sources"]),
    "land_use": ("base", ["id", "geometry", "bbox", "subtype", "class", "names"]),
    "land": ("base", ["id", "geometry", "bbox", "subtype", "class"]),
    "water": ("base", ["id", "geometry", "bbox", "subtype", "class", "names", "is_salt"]),
    "land_cover": ("base", ["id", "geometry", "bbox", "subtype", "cartography"]),
    "infrastructure": ("base", ["id", "geometry", "bbox", "subtype", "class", "names", "height"]),
    "place": ("places", ["id", "geometry", "bbox", "names", "taxonomy", "brand", "addresses", "sources"]),
    "division": ("divisions", ["id", "geometry", "bbox", "subtype", "names", "country", "population", "class", "capital_of_divisions"]),
    "division_area": ("divisions", ["id", "geometry", "bbox", "subtype", "names", "country"]),
}
if hasattr(pafs, "initialize_s3"):
    try:
        pafs.initialize_s3(pafs.S3LogLevel.Fatal, tls_ca_file_path=os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE"))
    except TypeError:
        pass
proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
fs = pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=proxy or None)

def hits(md, i, names):
    rg = md.row_group(i)
    s = {n: rg.column(names[n]).statistics for n in names}
    if any(v is None or not v.has_min_max for v in s.values()):
        return True
    return not (s["xmin"].min > BBOX[2] or s["xmax"].max < BBOX[0] or s["ymin"].min > BBOX[3] or s["ymax"].max < BBOX[1])

def one(path, cols):
    for attempt in range(4):
        try:
            f = pq.ParquetFile(fs.open_input_file(path), pre_buffer=True)
            md = f.metadata
            names = {}
            for c in range(md.num_columns):
                p = md.row_group(0).column(c).path_in_schema
                if p.startswith("bbox."): names[p[5:]] = c
            rgs = [i for i in range(md.num_row_groups) if hits(md, i, names)]
            if not rgs: return None
            have = set(f.schema_arrow.names)
            t = f.read_row_groups(rgs, columns=[c for c in cols if c in have])
            b = t["bbox"].combine_chunks()
            g = lambda n: pc.struct_field(b, n)
            m = pc.and_(pc.and_(pc.less_equal(g("xmin"), BBOX[2]), pc.greater_equal(g("xmax"), BBOX[0])),
                        pc.and_(pc.less_equal(g("ymin"), BBOX[3]), pc.greater_equal(g("ymax"), BBOX[1])))
            t = t.filter(m)
            return t if t.num_rows else None
        except Exception as e:
            err = e; time.sleep(2 ** attempt)
    raise err

for typ in (sys.argv[3].split(",") if len(sys.argv) > 3 else THEMES):
    theme, cols = THEMES[typ]
    t0 = time.time()
    base = f"overturemaps-us-west-2/release/{REL}/theme={theme}/type={typ}"
    files = [i.path for i in fs.get_file_info(pafs.FileSelector(base)) if i.path.endswith(".parquet")]
    with ThreadPoolExecutor(12) as ex:
        parts = [p for p in ex.map(lambda p: one(p, cols), files) if p is not None]
    t = pa.concat_tables(parts, promote_options="permissive")
    pq.write_table(t, f"{OUT}/{typ}.parquet", compression="zstd")
    print(typ, len(files), "files", t.num_rows, "rows", round(time.time() - t0), "s", flush=True)
