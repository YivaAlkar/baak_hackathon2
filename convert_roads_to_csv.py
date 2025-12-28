
import json
import csv
import math

def main():
    print("Reading roads.geojson...")
    try:
        with open(r"c:\Users\muham\sondeneme\baak_frontend\data\roads.geojson", "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        print("Error: roads.geojson not found.")
        return

    features = data.get("features", [])
    print(f"Total features: {len(features)}")
    
    # OUTPUT FILE
    output_path = r"c:\Users\muham\sondeneme\PythonProject6\baak-backend\server\data\address_data.csv"
    
    # SAMPLING (Must match frontend app.js STEP = 20)
    STEP = 20
    
    count = 0
    with open(output_path, "w", encoding="utf-8", newline="") as out_f:
        writer = csv.writer(out_f)
        # Header matching existing address_data.csv format
        writer.writerow(["neighborhood", "building_latitude", "building_longitude", "container_count"])
        
        for idx, f in enumerate(features):
            if idx % STEP != 0:
                continue
                
            geom = f.get("geometry", {})
            props = f.get("properties", {})
            
            if geom.get("type") != "LineString":
                continue
                
            coords = geom.get("coordinates", [])
            if not coords:
                continue
                
            # Get midpoint
            mid_idx = len(coords) // 2
            pt = coords[mid_idx] # [lon, lat]
            lon = pt[0]
            lat = pt[1]
            
            # Neighborhood name
            neigh = props.get("İdari Mahalle Adı", "Bilinmeyen")
            
            # Write row (Simulate 1 container)
            writer.writerow([neigh, lat, lon, 1])
            count += 1
            
    print(f"Successfully wrote {count} points to {output_path}")

if __name__ == "__main__":
    main()
