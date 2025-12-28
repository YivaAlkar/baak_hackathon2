"""
CVRP (Capacitated Vehicle Routing Problem) Optimizer
Çöp kamyonları için rota optimizasyonu - OR-Tools kullanarak
"""
from __future__ import annotations
import math
from typing import List, Dict
import numpy as np
from ortools.constraint_solver import pywrapcp, routing_enums_pb2


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """İki koordinat arasındaki mesafeyi km cinsinden hesapla"""
    R = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


def build_distance_matrix(lats: List[float], lons: List[float]) -> np.ndarray:
    """Mesafe matrisi oluştur (metre cinsinden, OR-Tools için integer)"""
    n = len(lats)
    matrix = np.zeros((n, n), dtype=int)
    for i in range(n):
        for j in range(n):
            if i != j:
                km = haversine_km(lats[i], lons[i], lats[j], lons[j])
                matrix[i, j] = int(km * 1000)  # metre
    return matrix


def solve_cvrp(
    distance_matrix: np.ndarray,
    demands: List[int],
    vehicle_capacities: List[int],
    depot: int = 0,
    time_limit_seconds: int = 10
) -> Dict[int, List[int]]:
    """
    CVRP çözümü - Birden fazla araç için optimum rotaları hesapla
    
    Args:
        distance_matrix: Metre cinsinden mesafe matrisi
        demands: Her noktanın talebi (birim)
        vehicle_capacities: Her aracın kapasitesi (birim)
        depot: Depo indeksi (başlangıç/bitiş noktası)
        time_limit_seconds: Çözüm için max süre
    
    Returns:
        Dict[vehicle_id, List[node_indices]] - Her araç için rota
    """
    num_nodes = len(demands)
    num_vehicles = len(vehicle_capacities)
    
    # Manager
    manager = pywrapcp.RoutingIndexManager(num_nodes, num_vehicles, depot)
    routing = pywrapcp.RoutingModel(manager)
    
    # Mesafe callback
    def distance_callback(from_index, to_index):
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(distance_matrix[from_node, to_node])
    
    transit_callback_index = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
    
    # Kapasite kısıtı
    def demand_callback(from_index):
        from_node = manager.IndexToNode(from_index)
        return demands[from_node]
    
    demand_callback_index = routing.RegisterUnaryTransitCallback(demand_callback)
    routing.AddDimensionWithVehicleCapacity(
        demand_callback_index,
        0,  # slack
        vehicle_capacities,
        True,  # start cumul at zero
        'Capacity'
    )
    
    # Arama parametreleri
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.FromSeconds(time_limit_seconds)
    
    # Çöz
    solution = routing.SolveWithParameters(search_params)
    
    routes = {}
    if solution:
        for vehicle_id in range(num_vehicles):
            route = []
            index = routing.Start(vehicle_id)
            while not routing.IsEnd(index):
                node = manager.IndexToNode(index)
                route.append(node)
                index = solution.Value(routing.NextVar(index))
            # Depoya dönüşü ekle
            route.append(depot)
            # Sadece gerçek iş yapan araçları dahil et
            if len(route) > 2:
                routes[vehicle_id] = route
    
    return routes


def calculate_route_stats(points: List[Dict], route: List[int]) -> Dict:
    """Rota istatistiklerini hesapla"""
    total_km = 0.0
    for i in range(len(route) - 1):
        p1, p2 = points[route[i]], points[route[i+1]]
        total_km += haversine_km(p1["lat"], p1["lon"], p2["lat"], p2["lon"])
    
    fuel_l = (total_km / 100) * 35  # 35L/100km
    time_min = (total_km / 25) * 60  # 25 km/h ortalama hız
    
    return {
        "distance_km": round(total_km, 2),
        "fuel_l": round(fuel_l, 2),
        "time_min": round(time_min, 0),
        "stops": len(route) - 2  # Depo hariç
    }
