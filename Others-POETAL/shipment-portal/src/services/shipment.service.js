import { apiService } from './api.service';

// All paths are relative — axios baseURL is https://noren-iqk3.onrender.com
const P = '/api/shipment-portal';

class ShipmentService {
  getDashboardStats(params = {}) {
    return apiService.get(`${P}/dashboard/stats`, params);
  }
  getOrders(params = {}) {
    return apiService.get(`${P}/orders`, params);
  }
  getOrderDetails(id) {
    return apiService.get(`${P}/orders/${id}`);
  }
  getShipments(params = {}) {
    return apiService.get(`${P}/shipments`, params);
  }
  getShipmentDetails(id) {
    return apiService.get(`${P}/shipments/${id}`);
  }
  createShipment(data) {
    return apiService.post(`${P}/shipments`, data);
  }
  updateShipmentStatus(id, data) {
    return apiService.patch(`${P}/shipments/${id}/status`, data);
  }
  cancelShipment(id, data) {
    return apiService.post(`${P}/shipments/${id}/cancel`, data);
  }
}

export const shipmentService = new ShipmentService();
