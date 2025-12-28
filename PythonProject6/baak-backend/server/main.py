"""
BAAK - Çöp Kamyonu Rota Optimizasyonu Backend
Nilüfer Belediyesi Hackathon Projesi
"""
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
from typing import List, Dict, Any
import pandas as pd

from .optimizer import (
    build_distance_matrix,
    solve_cvrp,
    calculate_route_stats,
    haversine_km
)

# ============================================
# AYARLAR
# ============================================
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

# ============================================
# VERİ YÜKLEME
# ============================================
class DataStore:
    def __init__(self):
        self.address_df = None
        self.fleet_df = None
        self.population_df = None
        self.history_df = None
        self.load_data()
    
    def load_data(self):
        """CSV dosyalarını yükle"""
        print("[INFO] Loading data...")
        
        # 1. Address Data
        addr_path = DATA_DIR / "address_data.csv"
        if addr_path.exists():
            try:
                self.address_df = pd.read_csv(addr_path, sep=None, engine="python")
                # Koordinat kolonlarını temizle
                for col in ["building_latitude", "building_longitude"]:
                    if col in self.address_df.columns:
                        self.address_df[col] = pd.to_numeric(self.address_df[col], errors="coerce")
                self.address_df = self.address_df.dropna(subset=["building_latitude", "building_longitude"])
                print(f"[INFO] Loaded address_data.csv: {len(self.address_df)} rows")
            except Exception as e:
                print(f"[ERROR] address_data.csv: {e}")
        
        # 2. Fleet Data
        fleet_path = DATA_DIR / "fleet.csv"
        if fleet_path.exists():
            try:
                self.fleet_df = pd.read_csv(fleet_path, sep=None, engine="python")
                print(f"[INFO] Loaded fleet.csv: {len(self.fleet_df)} rows")
            except Exception as e:
                print(f"[ERROR] fleet.csv: {e}")
        
        # 3. Population Data (mahalle_nufus.csv)
        pop_path = DATA_DIR / "mahalle_nufus.csv"
        if pop_path.exists():
            try:
                self.population_df = pd.read_csv(pop_path, sep=";")
                # Clean Data
                if "mahalle" in self.population_df.columns:
                    self.population_df["neighborhood"] = self.population_df["mahalle"].astype(str).str.replace(" MAHALLESİ", "").str.strip()
                if "nufus" in self.population_df.columns: # Fixed column name
                    self.population_df["population"] = (
                        self.population_df["nufus"]
                        .astype(str)
                        .str.replace(".", "")
                        .str.replace(",", "")
                        .astype(int)
                    )
                # Calculate simple density metric (population) - area not available so using population as proxy
                if "population" in self.population_df.columns:
                    self.population_df["population_density"] = self.population_df["population"]
                
                print(f"[INFO] Loaded mahalle_nufus.csv: {len(self.population_df)} rows")
            except Exception as e:
                print(f"[ERROR] mahalle_nufus.csv: {e}")
        else:
             print("[WARN] mahalle_nufus.csv not found!")

        # 4. History Data (Optional)
        hist_path = DATA_DIR / "all_merged_data.csv"
        if hist_path.exists():
            try:
                self.history_df = pd.read_csv(hist_path, usecols=['Enlem', 'Boylam', 'Durum'])
                print(f"[INFO] Loaded all_merged_data.csv: {len(self.history_df)} rows")
            except Exception as e:
                print(f"[ERROR] all_merged_data.csv: {e}")
                self.history_df = None
        else:
            print("[WARN] all_merged_data.csv not found (History points disabled)")

    def get_neighborhoods(self):
        """Mevcut mahalleleri ve istatistiklerini listele"""
        # 1. Konteyner verisini hazırla
        container_stats = None
        if self.address_df is not None and "neighborhood" in self.address_df.columns:
            container_stats = (
                self.address_df.groupby("neighborhood")
                .agg(
                    count=("neighborhood", "count"),
                    container_total=("container_count", "sum")
                )
                .reset_index()
            )
            container_stats["neighborhood_norm"] = container_stats["neighborhood"].astype(str).str.upper().str.strip()
        
        # 2. Nüfus verisi (Ana kaynak)
        neighborhoods = []
        
        if self.population_df is not None:
            # Iterate population df (Base)
            for _, row in self.population_df.iterrows():
                name = row.get("neighborhood", "Unknown")
                pop = int(row.get("population", 0))
                
                # Container stats lookup
                count = 0
                total = 0
                
                if container_stats is not None:
                    # Try to find match
                    match = container_stats[container_stats["neighborhood_norm"] == str(name).upper().strip()]
                    if not match.empty:
                        count = int(match.iloc[0]["count"])
                        total = int(match.iloc[0]["container_total"])
                
                neighborhoods.append({
                    "name": name,
                    "population": pop,
                    "count": count,
                    "container_total": total
                })
            # Sor by population desc
            neighborhoods.sort(key=lambda x: x["population"], reverse=True)
            
        elif container_stats is not None:
            # Fallback if no population data
            for _, row in container_stats.iterrows():
                neighborhoods.append({
                    "name": row["neighborhood"],
                    "population": 0,
                    "count": int(row["count"]),
                    "container_total": int(row["container_total"])
                })
                
        return {"neighborhoods": neighborhoods}
    
    def get_points(self, neighborhood: str = None, limit: int = 200) -> List[Dict]:
        """Koordinat noktalarını getir (Rota optimizasyonu için)"""
        if self.address_df is None:
            return []
        
        df = self.address_df.copy()
        if neighborhood and neighborhood != "(Tümü)":
            df = df[df["neighborhood"].astype(str) == str(neighborhood)]
        
        if len(df) > limit:
            df = df.sample(limit, random_state=42)
        
        points = []
        for _, row in df.iterrows():
            points.append({
                "lat": float(row["building_latitude"]),
                "lon": float(row["building_longitude"]),
                "container_count": int(row.get("container_count", 1)),
                "neighborhood": str(row.get("neighborhood", ""))
            })
        return points

    def get_all_points(self):
        """Heatmap için tüm noktaları ağırlığıyla getir"""
        if self.address_df is None:
            return {"points": []}
            
        # Population Map for Weighting
        pop_map = {}
        max_pop = 1
        if self.population_df is not None:
            for _, row in self.population_df.iterrows():
                name = str(row.get("neighborhood", "")).upper().strip()
                pop = int(row.get("population", 0))
                pop_map[name] = pop
            if pop_map:
                max_pop = max(pop_map.values())

        points = []
        for _, row in self.address_df.iterrows():
            try:
                lat = float(row["building_latitude"])
                lon = float(row["building_longitude"])
                neigh = str(row.get("neighborhood", "")).upper().strip()
                pop = pop_map.get(neigh, 0)
                
                ratio = pop / max_pop if max_pop > 0 else 0
                weight = 0.2 + (ratio * 0.8)
                
                points.append({
                    "lat": lat,
                    "lon": lon,
                    "weight": round(weight, 2),
                    "population": pop,
                    "neighborhood": row.get("neighborhood", "")
                })
            except:
                continue
                
        return {"points": points}

    def get_history_points(self):
        """Geçmiş verilerden sık duraklanan noktalar"""
        if self.history_df is None:
            return []
        # Return empty list if df is None, handled above
        return []

    def get_vehicles(self) -> List[Dict]:
        """Araç filosunu getir"""
        if self.fleet_df is None or self.fleet_df.empty:
            return [
                {"id": "1", "name": "Kamyon 1", "plate": "16 BK 001", "driver": "Ahmet Yılmaz", "capacity_ton": 10},
            ]
        
        vehicles = []
        for i, row in self.fleet_df.iterrows():
            vehicles.append({
                "id": str(i + 1),
                "name": f"Kamyon {i + 1}",
                "plate": str(row.get("plate", f"16 BK {i+1:03d}")),
                "driver": str(row.get("driver", f"Sürücü {i+1}")),
                "capacity_ton": float(row.get("capacity_ton", 10)),
                "load_ton": float(row.get("load_ton", 0))
            })
        return vehicles

# Veriyi yükle
store = DataStore()

# ============================================
# FASTAPI UYGULAMASI
# ============================================
app = FastAPI(
    title="BAAK Rota Optimizasyonu",
    description="Çöp kamyonları için CVRP tabanlı rota optimizasyonu",
    version="1.0.0"
)

# CORS - tüm originlere izin ver
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================
# API ENDPOINT'LERİ
# ============================================

@app.get("/api/health")
def health_check():
    return {"status": "ok"}



@app.get("/api/neighborhoods")
def get_neighborhoods():
    return store.get_neighborhoods()

@app.get("/api/vehicles")
def get_vehicles():
    return {"vehicles": store.get_vehicles()}

@app.get("/api/all-points")
def get_all_points():
    return store.get_all_points()

@app.get("/api/history-points")
def get_history_points():
    """Geçmiş verilerden (all_merged_data.csv) tekrar eden duraklamaları getir."""
    return store.get_history_points()




@app.get("/api/optimize")
def optimize_routes(
    day: str = "Pazartesi",
    vehicle_id: str = "1",
    neighborhood: str = "19 MAYIS",
    limit: int = 200,
    max_vehicles: int = None
):
    """
    Filo için optimum rotaları hesapla
    
    - **day**: Gün (ör: Pazartesi)
    - **vehicle_id**: Araç ID (opsiyonel)
    - **neighborhood**: Mahalle adı
    - **limit**: Max nokta sayısı
    - **max_vehicles**: Kullanılacak maksimum araç sayısı (Opsiyonel)
    """
    # Noktaları al
    points = store.get_points(neighborhood=neighborhood, limit=limit)
    
    if len(points) < 3:
        raise HTTPException(
            status_code=400, 
            detail=f"'{neighborhood}' için yeterli nokta yok (min 3, mevcut: {len(points)})"
        )
    
    # Araçları al
    vehicles = store.get_vehicles()
    
    # Araç sayısını filtrele
    if max_vehicles is not None and max_vehicles > 0:
        vehicles = vehicles[:max_vehicles]
    
    # Mesafe matrisi
    lats = [p["lat"] for p in points]
    lons = [p["lon"] for p in points]
    distance_matrix = build_distance_matrix(lats, lons)
    
    # Talepler: Her nokta 1 birim, depo 0
    demands = [1] * len(points)
    demands[0] = 0
    
    # Kapasiteler: Her 10 ton = ~20 konteyner
    capacities = [max(int(v["capacity_ton"] * 2), 15) for v in vehicles]
    
    # CVRP çöz
    routes = solve_cvrp(
        distance_matrix=distance_matrix,
        demands=demands,
        vehicle_capacities=capacities,
        depot=0,
        time_limit_seconds=10
    )
    
    # GeoJSON ve istatistikler
    colors = ["#1976d2", "#d32f2f", "#388e3c", "#fbc02d", "#8e24aa", "#e64a19"]
    features = []
    total_stats = {"distance_km": 0, "fuel_l": 0, "time_min": 0, "stops": 0}
    
    for v_idx, route in routes.items():
        vehicle = vehicles[v_idx] if v_idx < len(vehicles) else {"id": str(v_idx), "plate": "", "driver": ""}
        stats = calculate_route_stats(points, route)
        
        # Konteyner istatistikleri
        route_containers = sum(points[i].get("container_count", 1) for i in route if i != 0)
        
        # Toplam istatistikler
        total_stats["distance_km"] += stats["distance_km"]
        total_stats["fuel_l"] += stats["fuel_l"]
        total_stats["time_min"] = max(total_stats["time_min"], stats["time_min"])  # En uzun rota
        total_stats["stops"] += stats["stops"]
        
        # GeoJSON feature
        coords = [[points[i]["lon"], points[i]["lat"]] for i in route]
        features.append({
            "type": "Feature",
            "properties": {
                "vehicle_id": vehicle["id"],
                "plate": vehicle.get("plate", ""),
                "driver": vehicle.get("driver", ""),
                "color": colors[v_idx % len(colors)],
                "distance_km": stats["distance_km"],
                "fuel_l": stats["fuel_l"],
                "time_min": stats["time_min"],
                "stops": stats["stops"],
                "container_total": route_containers,
                "utilization": round(min(route_containers / 20.0, 1.0) * 100, 1) # Basit bir doluluk hesabı (20 konteyner kapasite varsayımı)
            },
            "geometry": {
                "type": "LineString",
                "coordinates": coords
            }
        })
    
    # Yuvarlama
    total_stats["distance_km"] = round(total_stats["distance_km"], 2)
    total_stats["fuel_l"] = round(total_stats["fuel_l"], 2)
    total_stats["time_min"] = round(total_stats["time_min"], 0)
    total_stats["vehicle_count"] = len(routes)
    
    return {
        "route_geojson": {
            "type": "FeatureCollection",
            "features": features
        },
        "stats": total_stats
    }
