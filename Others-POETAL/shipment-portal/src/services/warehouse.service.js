import { apiService } from './api.service';

const P = '/api/shipment-portal';

class WarehouseService {
  getWarehouses() {
    return apiService.get(`${P}/warehouses`);
  }
  getDashboard(params = {}) {
    return apiService.get(`${P}/warehouse/dashboard`, params);
  }
  startPacking(shipmentId) {
    return apiService.post(`${P}/packing/start`, { shipment_id: shipmentId });
  }
  completePacking(shipmentId, data) {
    return apiService.post(`${P}/packing/${shipmentId}/complete`, data);
  }
  getManifests(params = {}) {
    return apiService.get(`${P}/dispatch/manifests`, params);
  }
  createManifest(data) {
    return apiService.post(`${P}/dispatch/manifests`, data);
  }
  confirmPickup(manifestId, data) {
    return apiService.post(`${P}/dispatch/manifests/${manifestId}/confirm-pickup`, data);
  }
}

export const warehouseService = new WarehouseService();
