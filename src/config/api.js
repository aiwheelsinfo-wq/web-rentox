import axios from 'axios';

export const RAZORPAY_KEY = 'rzp_live_U77QhmZNV2ToTp'; // Live Key matching backend get_razorpay_config.php

export const endpoints = {
  getPaymentConfig: '/api/rentox?op=getPaymentConfig',
  sendOtp: '/api/rentox?op=sendOtp',
  verifyOtp: '/api/rentox?op=verifyOtp',
  selectCarCostList: '/api/rentox?op=selectCarCostList',
  getInvoiceData: '/api/rentox?op=getInvoiceData',
  saveBooking: '/api/rentox?op=saveBooking',
  updatePayment: '/api/rentox?op=updatePayment',
  bookingStatus: '/api/rentox?op=bookingStatus',
  cancelBooking: '/api/rentox?op=cancelBooking',
  driverDetails: '/api/rentox?op=driverDetails',
  customerReferral: '/api/rentox?op=customerReferral',
  customerReg: '/api/rentox?op=customerReg',
  getCustomerData: '/api/rentox?op=getCustomerData',
  tripLiveMapping: '/api/rentox?op=tripLiveMapping',
  saveLocalTaxi: '/api/rentox?op=saveLocalTaxi',
  getCityBoundaries: '/api/rentox?op=getCityBoundaries',
  getBookingConfig: '/api/rentox?op=getBookingConfig',
  agentApi: '/api/rentox?op=agentApi',
  getServiceStatus: '/api/rentox?op=getServiceStatus',
  submitTripReview: '/api/rentox?op=submitTripReview',
  getTripReview: '/api/rentox?op=getTripReview',
  submitIncidentReport: '/api/rentox?op=submitIncidentReport',
  getTripIncidents: '/api/rentox?op=getTripIncidents',
  support: '/api/rentox?op=support',
  logout: '/api/rentox?op=logout',
};

const apiClient = axios.create({
  headers: { 'X-Rentox-Web': '1' },
  timeout: 30000,
});

apiClient.interceptors.response.use(undefined, error => {
  if (error.response?.status === 401 && sessionStorage.getItem('cust_phone_number')) {
    window.dispatchEvent(new Event('rentox-session-ended'));
  }
  return Promise.reject(error);
});

export default apiClient;
