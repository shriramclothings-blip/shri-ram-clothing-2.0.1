import { apiService } from './api.service';

const P = '/api/shipment-portal';

export const portalService = {
  // Returns
  getReturns:       (params) => apiService.get(`${P}/returns`, params),
  getReturnDetails: (id)     => apiService.get(`${P}/returns/${id}`),
  createReturn:     (data)   => apiService.post(`${P}/returns`, data),
  approveReturn:    (id, d)  => apiService.post(`${P}/returns/${id}/approval`, d),
  receiveReturn:    (id, d)  => apiService.post(`${P}/returns/${id}/receive`, d),
  getRTOs:          (params) => apiService.get(`${P}/rto`, params),

  // Staff
  getStaff:    (params) => apiService.get(`${P}/staff`, params),
  createStaff: (data)   => apiService.post(`${P}/staff`, data),
  updateStaff: (id, d)  => apiService.put(`${P}/staff/${id}`, d),

  // Reports — all pass range as query param
  getShipmentReport:     (params) => apiService.get(`${P}/reports/shipments`, params),
  getCourierPerformance: (params) => apiService.get(`${P}/reports/courier-performance`, params),
  getCODReport:          (params) => apiService.get(`${P}/reports/cod`, params),
  exportReport:          (type, range) =>
    apiService.download(
      `${P}/reports/export?type=${type}&range=${range}`,
      `${type}_${Date.now()}.csv`
    ),

  // Search
  search: (q) => apiService.get(`${P}/search`, { q }),
};
