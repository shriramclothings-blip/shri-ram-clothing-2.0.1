import { apiService } from './api.service';

const P = '/api/shipment-portal';

class CourierService {
  getCouriers(params = {}) {
    return apiService.get(`${P}/couriers`, params);
  }
  getCourierDetails(id) {
    return apiService.get(`${P}/couriers/${id}`);
  }
  createCourier(data) {
    return apiService.post(`${P}/couriers`, data);
  }
  updateCourier(id, data) {
    return apiService.put(`${P}/couriers/${id}`, data);
  }
  manualBooking(data) {
    return apiService.post(`${P}/bookings/manual`, data);
  }
  updateShipmentStatus(id, data) {
    return apiService.patch(`${P}/shipments/${id}/status`, data);
  }
  cancelShipment(id, data) {
    return apiService.post(`${P}/shipments/${id}/cancel`, data);
  }
}

export const courierService = new CourierService();
