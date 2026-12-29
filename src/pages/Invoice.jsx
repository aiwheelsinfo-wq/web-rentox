import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from '../config/api';
import Swal from 'sweetalert2';
import { AppContext } from '../context/AppContext';
import { endpoints, RAZORPAY_KEY } from '../config/api';
import { parseRoute } from '../utils/routeHelper';
import Profile from './Profile';

function CheckoutLogin({ onDismiss, ...props }) {
  const dialog = React.useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} aria-label="Sign in to continue booking" onCancel={onDismiss}
      className="m-auto w-[94vw] max-w-md max-h-[90dvh] overflow-auto rounded-2xl bg-white p-0 backdrop:bg-black/60">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-white px-4 py-2">
        <strong className="text-sm">Sign in to continue booking</strong>
        <button type="button" aria-label="Close login" className="w-9 h-9 text-xl" onClick={onDismiss}>&times;</button>
      </div>
      <Profile {...props} onCheckoutLogin={(phone) => {
        if (dialog.current?.open) props.onCheckoutLogin(phone);
      }} />
    </dialog>
  );
}

const Invoice = () => {
  const navigate = useNavigate();
  const {
    tripType,
    fromAddress,
    toAddress,
    pickupDate,
    pickupTime,
    returnDate,
    returnTime,
    fromLat,
    fromLng,
    toLat,
    toLng,
    selectedCar,
    tempBookingId,
    setTempBookingId,
    phoneNumber,
    isLoggedIn,
    userRole,
    setUserRole,
    agentStatus,
    agentProfile,
    loginUser,
    agentCommission,
    setAgentCommission
  } = useContext(AppContext);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [custMobile, setCustMobile] = useState('');
  
  // Passenger / Traveler States (Optional)
  const [showPassengerInfo, setShowPassengerInfo] = useState(false);
  const [passengerName, setPassengerName] = useState('');
  const [passengerAge, setPassengerAge] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('');
  
  // GST States
  const [includeGst, setIncludeGst] = useState(false);
  const [gstNumber, setGstNumber] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [businessPincode, setBusinessPincode] = useState('');

  const [commissionRatePerKm, setCommissionRatePerKm] = useState(0.0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem('search_tempBookingId') === '347') {
      sessionStorage.removeItem('search_tempBookingId');
      setTempBookingId('');
    }
  }, []);
  const [errorMsg, setErrorMsg] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [razorpayKey, setRazorpayKey] = useState(RAZORPAY_KEY);

  useEffect(() => {
    // Pre-fetch Razorpay Key for instant payment modal launch
    axios.get(endpoints.getPaymentConfig)
      .then(res => {
        if (res.data && res.data.success && res.data.razorpay_key) {
          setRazorpayKey(res.data.razorpay_key);
        }
      })
      .catch(err => console.warn("Failed to pre-fetch active Razorpay key:", err));
  }, []);

  const [showLogin, setShowLogin] = useState(false);
  const [resumeCheckout, setResumeCheckout] = useState(false);
  const [loadedPhone, setLoadedPhone] = useState(null);
  const bookingForm = React.useRef(null);

  useEffect(() => {
    if (!selectedCar) navigate('/');
    if (!selectedCar || !isLoggedIn || !phoneNumber) return;
    const controller = new AbortController();
    fetchCustomerDetails(controller.signal);
    return () => controller.abort();
  }, [isLoggedIn, selectedCar, phoneNumber, navigate]);

  useEffect(() => {
    if (resumeCheckout && isLoggedIn && phoneNumber && loadedPhone === phoneNumber) {
      setResumeCheckout(false);
      bookingForm.current?.requestSubmit();
    }
  }, [resumeCheckout, isLoggedIn, loadedPhone, phoneNumber]);

  const fetchCustomerDetails = async (signal) => {
    try {
      const response = await axios.post(endpoints.getCustomerData, {
        phone_number: phoneNumber
      }, { signal });
      if (signal.aborted) return;
      if (response.data && response.data.status === 'success' && response.data.user) {
        const u = response.data.user;
        const clean = (val, defaultVal = '') => {
          if (!val) return defaultVal;
          const s = val.toString().trim();
          return s.toLowerCase() === 'not filled' ? defaultVal : s;
        };
        setName(current => current || clean(u.name));
        setEmail(current => current || clean(u.email));
        setCity(current => current || clean(u.city));
        setPincode(current => current || clean(String(u.pincode) === '0' ? '' : u.pincode));
        setCustMobile(current => current || clean(u.phone_number, phoneNumber));
      }
    } catch {
      // Allow manual entry when the customer profile is unavailable.
    } finally {
      if (!signal.aborted) {
        setCustMobile(current => current || phoneNumber);
        setLoadedPhone(phoneNumber);
      }
    }
  };

  const calculateDays = () => {
    if (!pickupDate || !returnDate) return 1;
    const dep = new Date(pickupDate + 'T00:00:00');
    const ret = new Date(returnDate + 'T00:00:00');
    const diffTime = Math.abs(ret - dep);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays <= 0 ? 1 : diffDays;
  };

  const isEarlyMorning = (timeStr, currentTripType = tripType) => {
    if (!timeStr) return false;
    try {
      const clean = timeStr.trim().toUpperCase();
      let hour = -1;
      let minute = 0;
      if (clean.includes('AM') || clean.includes('PM')) {
        const parts = clean.replace('AM', '').replace('PM', '').trim().split(':');
        hour = parseInt(parts[0], 10);
        if (parts.length > 1) minute = parseInt(parts[1], 10);
        if (clean.includes('AM')) {
          if (hour === 12) hour = 0;
        } else if (clean.includes('PM')) {
          if (hour !== 12) hour += 12;
        }
      } else {
        const parts = clean.split(':');
        hour = parseInt(parts[0], 10);
        if (parts.length > 1) minute = parseInt(parts[1], 10);
      }
      // For Round-Trip: Early Morning is 1:00 AM to 6:30 AM
      if (currentTripType === 'Round-Trip' || currentTripType === 'Round-trip') {
        return (hour >= 1 && hour < 6) || (hour === 6 && minute <= 30);
      }
      return (hour >= 1 && hour < 6) || (hour === 6 && minute === 0);
    } catch (_) {
      return false;
    }
  };

  const days = calculateDays();
  const driverAllowancePerDay = parseFloat(selectedCar?.driverAllowance || 400);
  const dynamicAllowanceAmt = parseFloat(selectedCar?.driverAllowance || 500);
  const earlyMorningFee = (isEarlyMorning(pickupTime, tripType) && (tripType === 'One-Way' || tripType === 'Round-Trip')) ? dynamicAllowanceAmt : 0;
  const rawBaseFare = selectedCar ? parseFloat(selectedCar.discounted_price || selectedCar.baseAmount) : 0;
  const trafficSurcharge = selectedCar ? parseFloat(selectedCar.traffic_surcharge || 0) : 0;
  const baseFareOnly = Math.max(0, rawBaseFare - trafficSurcharge);
  
  // Daily KM Limit (default to 300 for Round-Trip matching Flutter app)
  const dailyLimit = selectedCar ? parseFloat(selectedCar.kmPerDay || (tripType === 'Round-Trip' ? 300 : 250)) : (tripType === 'Round-Trip' ? 300 : 250);
  
  const isLocalTaxi = (tripType || '').toLowerCase().replace(/[-_]/g, ' ').includes('local taxi');

  // Commission calculation (Disabled for Local Taxi)
  const currentCommission = (!isLocalTaxi && userRole === 'agent')
    ? (tripType === 'Round-Trip' ? (commissionRatePerKm * dailyLimit * days) : (parseFloat(agentCommission) || 0))
    : 0;

  // Total Trip Fare (includes base km charge + driver allowance + agent commission + early morning fee)
  const roundTripEstimatedFare = (dailyLimit * parseFloat(selectedCar?.kmRate || 13) * days) + (driverAllowancePerDay * days) + currentCommission + earlyMorningFee;
  const tripFare = tripType === 'Round-Trip' ? roundTripEstimatedFare : (rawBaseFare + currentCommission + earlyMorningFee);
  
  // Round trip advance: Fixed base advance (₹4/KM) + early morning fee ONLY (Agent Commission is NOT added to advance)
  const roundTripBaseAdvance = (dailyLimit * 4.0 * days) + earlyMorningFee;
  const roundTripAdvance = roundTripBaseAdvance;

  const isOneWay = (tripType === 'One-way' || tripType === 'One-Way');
  const isRoundTrip = (tripType === 'Round-Trip' || tripType === 'Round-trip');
  const hasOneWayAdvance = isOneWay && Boolean(selectedCar?.advance_payment_active) && parseFloat(selectedCar?.advance_amount || 0) > 0;
  const hasRoundTripAdvance = isRoundTrip && Boolean(selectedCar?.advance_payment_active) && (
    (parseFloat(selectedCar?.advance_amount || 0) > 0) || (parseFloat(selectedCar?.advance_payment_value || 0) > 0)
  );
  const hasAdvance = hasOneWayAdvance || hasRoundTripAdvance;

  let payableNow, advanceAmount, gstAmount, remainingBalance;
  if (hasOneWayAdvance) {
    advanceAmount = parseFloat(selectedCar.advance_amount);
    payableNow = advanceAmount;
    remainingBalance = parseFloat(selectedCar.remaining_balance || (tripFare - advanceAmount));
    gstAmount = 0;
  } else if (hasRoundTripAdvance) {
    const advType = selectedCar?.advance_payment_type || 'percentage';
    const advVal = parseFloat(selectedCar?.advance_payment_value || 10);
    advanceAmount = (advType === 'fixed') ? Math.min(tripFare, advVal) : Math.round(tripFare * (advVal / 100.0));
    payableNow = advanceAmount;
    remainingBalance = Math.max(0, tripFare - advanceAmount);
    gstAmount = 0;
  } else if (isLocalTaxi || isOneWay || tripType === 'Local-Duty' || tripType === 'Local-duty' || isRoundTrip) {
    payableNow = 0;
    advanceAmount = 0;
    gstAmount = 0;
    remainingBalance = tripFare;
  } else {
    advanceAmount = (rawBaseFare + earlyMorningFee) * 0.25;
    gstAmount = (rawBaseFare + earlyMorningFee) * 0.05;
    payableNow = advanceAmount + gstAmount;
    remainingBalance = tripFare - advanceAmount;
  }

  const handlePayNow = (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!isLoggedIn) return setShowLogin(true);
    if (!name.trim()) return setErrorMsg('Please enter your full name.');
    if (!email.trim()) return setErrorMsg('Please enter your email.');
    if (!city.trim()) return setErrorMsg('Please enter your city.');
    if (!pincode.trim() || pincode.trim().length !== 6) return setErrorMsg('Please enter a valid 6-digit pincode.');
    if (!custMobile.trim() || custMobile.trim().length !== 10) return setErrorMsg('Please enter a valid 10-digit customer mobile.');
    if (!/^\d+$/.test(custMobile)) return setErrorMsg('Mobile number must contain only numbers.');

    if (includeGst) {
      if (!gstNumber.trim() || gstNumber.trim().length !== 15) return setErrorMsg('Please enter a valid 15-digit GST number.');
      if (!businessName.trim()) return setErrorMsg('Please enter your business name.');
      if (!businessAddress.trim()) return setErrorMsg('Please enter your business address.');
      if (!businessPincode.trim() || businessPincode.trim().length !== 6) return setErrorMsg('Please enter a valid 6-digit business pincode.');
    }

    if (showPassengerInfo && passengerPhone.trim()) {
      if (!/^\d+$/.test(passengerPhone.trim()) || passengerPhone.trim().length !== 10) {
        return setErrorMsg('Please enter a valid 10-digit mobile number for the passenger, or leave it blank.');
      }
    }

    if (showPassengerInfo && passengerAge.trim()) {
      const parsedAge = parseInt(passengerAge.trim(), 10);
      if (isNaN(parsedAge) || parsedAge <= 0 || parsedAge > 120) {
        return setErrorMsg('Please enter a valid age between 1 and 120 for the passenger, or leave it blank.');
      }
    }

    setShowConfirmModal(true);
  };

  const submitBookingAndPayment = async () => {
    setShowConfirmModal(false);
    if (!isLoggedIn) return setShowLogin(true);
    setLoading(true);
    setErrorMsg('');

    const activeContact = (custMobile || phoneNumber || '').toString().trim();
    const activeName = (name || '').toString().trim();
    const activeEmail = (email || '').toString().trim();

    if (isLocalTaxi) {
      try {
        const response = await axios.post(endpoints.saveLocalTaxi, {
          booking_number: activeContact,
          phone_number: activeContact,
          name: activeName,
          email: activeEmail,
          city: city,
          pincode: pincode,
          from_address: fromAddress,
          to_address: toAddress || '',
          car_type: selectedCar?.carType || 'Hatchback',
          total_amount: Math.round(tripFare),
          distance: selectedCar?.packageKm || '7',
          from_lat: fromLat || null,
          from_lng: fromLng || null,
          to_lat: toLat || null,
          to_lng: toLng || null,
          date: pickupDate,
          tripTime: pickupTime,
          passenger_name: showPassengerInfo ? passengerName.trim() : '',
          passenger_age: showPassengerInfo ? passengerAge.trim() : '',
          passenger_phone: showPassengerInfo ? passengerPhone.trim() : '',
          is_booking_for_other: (showPassengerInfo && (passengerName.trim() || passengerPhone.trim() || passengerAge.trim())) ? 1 : 0
        }, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 10000
        });

        if (response.data && (response.data.status === 'success' || response.data.booking_id)) {
          const savedBookingId = (response.data.booking_id || '').toString();
          window.location.href = `/booking-success?id=${savedBookingId}`;
          return;
        } else {
          const msg = response.data?.message || 'Failed to save booking. Please try again.';
          setErrorMsg(msg);
          alert(msg);
          setLoading(false);
        }
      } catch (e) {
        console.error('Local Taxi booking error:', e);
        const errMsg = e.response?.data?.message || e.message || 'Error communicating with the server. Please try again.';
        setErrorMsg(errMsg);
        alert(errMsg);
        setLoading(false);
      }
      return;
    }

    const vendorEarnings = tripFare * 0.90;
    const platformCommission = tripFare * 0.10;

    // Build form body
    const body = new URLSearchParams();
    body.append('trip_type', tripType);
    body.append('car_type', selectedCar.carType);
    body.append('from_address', fromAddress);
    body.append('to_address', toAddress || '');
    body.append('distance', selectedCar.packageKm || '100');
    body.append('date', pickupDate);
    body.append('tripTime', pickupTime);
    body.append('name', activeName);
    body.append('email', activeEmail);
    body.append('userNumber', activeContact);
    body.append('pincode', pincode);
    body.append('toll_charge', '0');
    const finalTotalAmount = tripFare;
    body.append('total_amount', finalTotalAmount.toFixed(2));
    const isPayToDriver = !hasAdvance && (isLocalTaxi || isOneWay || tripType === 'Local-Duty' || tripType === 'Local-duty' || isRoundTrip);
    body.append('payment_type', isPayToDriver ? 'Pay to Driver' : 'Advance');
    if (hasAdvance) {
      body.append('paid_amount', advanceAmount.toFixed(2));
      body.append('remaining_balance', remainingBalance.toFixed(2));
    }
    body.append('agent_commission', userRole === 'agent' ? currentCommission.toFixed(2) : '0');
    body.append('city', city);
    const isLocalTaxiTrip = tripType === 'Local-taxi';
    const effectiveAgentComm = userRole === 'agent' ? currentCommission : 0;
    if (hasAdvance) {
      // Option B: For Advance bookings, Driver earns the Remaining Balance (Total - Advance),
      // strictly EXCLUDING any agent commission added by an agent.
      const driverRemaining = Math.max(0, remainingBalance - effectiveAgentComm);
      body.append('agni_amount', advanceAmount.toFixed(2));
      body.append('vendor_amount', driverRemaining.toFixed(2));
      if (tripType === 'Round-Trip') {
        const dailyAllowance = (driverAllowancePerDay * days) + earlyMorningFee;
        const baseFareTotal = dailyLimit * parseFloat(selectedCar.kmRate || 13) * days;
        body.append('base_charge', baseFareTotal.toFixed(2));
        body.append('driver_ta', dailyAllowance.toFixed(2));
      } else {
        body.append('base_charge', selectedCar.originalBaseAmount ? selectedCar.originalBaseAmount.toString() : selectedCar.baseAmount);
        body.append('driver_ta', selectedCar.driverAllowance || '0');
      }
    } else if (tripType === 'Round-Trip') {
      const dailyAllowance = (driverAllowancePerDay * days) + earlyMorningFee;
      const baseFareTotal = dailyLimit * parseFloat(selectedCar.kmRate || 13) * days;
      const rentoxEarning = dailyLimit * 2.0 * days;
      const vendorEarning = (dailyLimit * 11.0 * days) + dailyAllowance;
      body.append('base_charge', baseFareTotal.toFixed(2));
      body.append('driver_ta', dailyAllowance.toFixed(2));
      body.append('agni_amount', rentoxEarning.toFixed(2));
      body.append('vendor_amount', vendorEarning.toFixed(2));
    } else {
      body.append('base_charge', selectedCar.originalBaseAmount ? selectedCar.originalBaseAmount.toString() : selectedCar.baseAmount);
      body.append('driver_ta', selectedCar.driverAllowance || '0');
      body.append('agni_amount', isLocalTaxiTrip ? '0.00' : (rawBaseFare * 0.10).toFixed(2));
      body.append('vendor_amount', isLocalTaxiTrip ? rawBaseFare.toFixed(2) : (rawBaseFare * 0.90).toFixed(2));
    }
    body.append('user_type', userRole === 'agent' ? 'agent' : 'customer');
    body.append('customer_mob', activeContact);
    body.append('gst', includeGst.toString());
    body.append('gst_number', gstNumber);
    body.append('business_name', businessName);
    body.append('business_address', businessAddress);
    body.append('business_pincode', businessPincode);
    if (tripType === 'Round-Trip') {
      body.append('return_date', returnDate);
      body.append('return_time', returnTime);
    }
    if (tripType === 'One-way' && tempBookingId && tempBookingId !== '347') {
      body.append('bookingId', tempBookingId);
    }

    // Optional Passenger / Traveler info
    const hasPassenger = showPassengerInfo && Boolean(passengerName.trim() || passengerPhone.trim() || passengerAge.trim());
    body.append('passenger_name', showPassengerInfo ? passengerName.trim() : '');
    body.append('passenger_age', showPassengerInfo ? passengerAge.trim() : '');
    body.append('passenger_phone', showPassengerInfo ? passengerPhone.trim() : '');
    body.append('is_booking_for_other', hasPassenger ? '1' : '0');

    try {
      const response = await axios.post(endpoints.saveBooking, body, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });

      if (response.data && response.data.success === true && response.data.booking_id) {
        const savedBookingId = response.data.booking_id.toString();
        if (isPayToDriver) {
          setTempBookingId('');
          sessionStorage.removeItem('search_tempBookingId');
          window.location.href = `/booking-success?id=${savedBookingId}`;
          return;
        }
        launchRazorpayModal(savedBookingId);
      } else {
        const msg = response.data?.message || 'Failed to save booking. Please try again.';
        setErrorMsg(msg);
        alert(msg);
        setLoading(false);
      }
    } catch (e) {
      const errMsg = e.response?.data?.message || e.message || 'Error communicating with the server. Please try again.';
      setErrorMsg(errMsg);
      alert(errMsg);
      setLoading(false);
    }
  };

  const launchRazorpayModal = (bookingId) => {
    const activeContact = (custMobile || phoneNumber || '').toString().trim();
    const activeName = (name || '').toString().trim();
    const activeEmail = (email || '').toString().trim();

    if (!window.Razorpay) {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => launchRazorpayModal(bookingId);
      script.onerror = () => {
        setErrorMsg('Failed to load Razorpay payment gateway. Please disable ad-blockers and try again.');
        setLoading(false);
      };
      document.body.appendChild(script);
      return;
    }

    try {
      const options = {
        key: razorpayKey || RAZORPAY_KEY,
        amount: Math.round(payableNow * 100), // in paise
        currency: "INR",
        name: "Rentox Car Rental",
        description: `Advance Booking for Trip #${bookingId}`,
        image: "https://www.rentox.co.in/images/rentox_logo.png",
        handler: async function (response) {
          setLoading(true);
          try {
            const verifyResponse = await axios.post(endpoints.updatePayment, {
              booking_id: bookingId,
              payment_id: response.razorpay_payment_id,
              status: "success",
              amount: payableNow.toFixed(2)
            });
            if (verifyResponse.data && verifyResponse.data.success === true) {
              setTempBookingId('');
              sessionStorage.removeItem('search_tempBookingId');
              window.location.href = `/booking-success?id=${bookingId}`;
            } else {
              setErrorMsg('Payment successful, but failed to update status on server. Please contact support.');
              setLoading(false);
            }
          } catch (e) {
            setErrorMsg('Error verifying payment. Please do not close this window and contact support.');
            setLoading(false);
          }
        },
        modal: {
          ondismiss: function () {
            setErrorMsg('Payment checkout was closed. Please try again.');
            setLoading(false);
          }
        },
        prefill: {
          name: activeName,
          email: activeEmail,
          contact: activeContact
        },
        theme: {
          color: "#008CFF"
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (resp) {
        setErrorMsg(`Payment Failed: ${resp.error?.description || 'Transaction declined'}`);
        setLoading(false);
      });
      rzp.open();
      setLoading(false);
    } catch (err) {
      console.error('Razorpay launch error:', err);
      setErrorMsg('Failed to open payment gateway. Please check your browser popup blocker.');
      setLoading(false);
    }
  };

  if (!selectedCar) return null;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-brandBlue font-bold text-sm">
          <i className="fas fa-chevron-left mr-1"></i> Back
        </button>
        <h1 className="text-2xl font-black text-brandCharcoal uppercase tracking-tight">Checkout</h1>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* Left Side: Summary & Billing Details Form */}
        <div className="w-full lg:w-3/5 flex flex-col gap-6">
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-600 rounded-xl p-4 text-xs font-semibold flex items-center gap-2">
              <i className="fas fa-exclamation-circle text-sm"></i>
              {errorMsg}
            </div>
          )}

          {/* Booking Role & Agent Commission Card (Visible only for One-Way & Round-Trip, hidden for Local Taxi) */}
          {isLoggedIn && !isLocalTaxi && (
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm flex flex-col gap-4">
              {/* Booking Role Header Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 text-xs font-bold">
                    <i className="fas fa-user-shield"></i>
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-brandCharcoal tracking-tight">Booking Role</h3>
                    <p className="text-4xs text-gray-400 font-medium">Select account mode for this checkout</p>
                  </div>
                </div>

                {/* Segmented Control */}
                <div className="flex items-center bg-gray-100/80 p-1 rounded-xl border border-gray-200/70 h-11 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setUserRole('customer')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all h-9 flex items-center gap-1.5 ${
                      userRole === 'customer'
                        ? 'bg-white text-brandCharcoal shadow-sm border border-gray-200/50'
                        : 'text-gray-500 hover:text-brandCharcoal'
                    }`}
                  >
                    <i className="fas fa-user text-3xs"></i>
                    Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (agentStatus === 'approved') {
                        setUserRole('agent');
                      } else if (agentStatus === 'rejected') {
                        Swal.fire({
                          icon: 'error',
                          title: 'Agent Access Revoked',
                          text: `Your agent application was rejected or revoked by admin (${agentProfile?.rejection_reason || 'Documentation incomplete'}). Please re-apply in Profile.`,
                          confirmButtonColor: '#DC2626',
                          confirmButtonText: 'Go to Profile',
                          showCancelButton: true,
                          cancelButtonText: 'Stay as Customer'
                        }).then((result) => {
                          if (result.isConfirmed) {
                            navigate('/profile');
                          }
                        });
                      } else if (agentStatus === 'pending') {
                        Swal.fire({
                          icon: 'info',
                          title: 'Approval Pending',
                          text: 'Your agent application is under review by admin. Agent Mode will unlock once approved.',
                          confirmButtonColor: '#F5A623',
                        });
                      } else {
                        Swal.fire({
                          icon: 'warning',
                          title: 'Verified Agent Required',
                          text: 'Agent Mode requires an approved business account. Would you like to register in your Profile?',
                          showCancelButton: true,
                          confirmButtonText: 'Go to Profile',
                          confirmButtonColor: '#1C1F26',
                          cancelButtonText: 'Stay as Customer'
                        }).then((result) => {
                          if (result.isConfirmed) {
                            navigate('/profile');
                          }
                        });
                      }
                    }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all h-9 flex items-center gap-1.5 ${
                      userRole === 'agent'
                        ? 'bg-amber-400 text-brandCharcoal shadow-sm font-extrabold'
                        : 'text-gray-500 hover:text-brandCharcoal'
                    }`}
                  >
                    <i className="fas fa-briefcase text-3xs"></i>
                    Agent Mode
                  </button>
                </div>
              </div>

              {/* Agent Commission Section (Visible only when Agent Mode is selected) */}
              {userRole === 'agent' && (
                <div className="pt-3.5 border-t border-gray-100 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-brandCharcoal">
                      <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-3xs font-black">
                        ₹
                      </span>
                      <span>Agent Commission {tripType === 'Round-Trip' ? '(Per KM)' : ''}</span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-slate-600 bg-slate-100/90 border border-slate-200/80 px-2.5 py-0.5 rounded-full shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                      Included in total fare
                    </span>
                  </div>

                  {tripType === 'Round-Trip' ? (
                    <div className="flex flex-col gap-3">
                      {/* Interactive 4-Chip Selector */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { rate: 0.0, label: '₹0 / KM', sub: 'No Comm.' },
                          { rate: 1.0, label: '₹1 / KM', sub: `+₹${Math.round(1.0 * dailyLimit * days).toLocaleString('en-IN')}` },
                          { rate: 2.0, label: '₹2 / KM', sub: `+₹${Math.round(2.0 * dailyLimit * days).toLocaleString('en-IN')}` },
                          { rate: 3.0, label: '₹3 / KM', sub: `+₹${Math.round(3.0 * dailyLimit * days).toLocaleString('en-IN')}` },
                        ].map((opt) => {
                          const isSelected = commissionRatePerKm === opt.rate;
                          return (
                            <button
                              key={opt.rate}
                              type="button"
                              onClick={() => {
                                setCommissionRatePerKm(opt.rate);
                                setAgentCommission(opt.rate * dailyLimit * days);
                              }}
                              className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl border transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-400 border-amber-500 text-brandCharcoal shadow-sm ring-2 ring-amber-400/40 font-black'
                                  : 'bg-white border-gray-200 text-gray-700 hover:border-amber-300 hover:bg-amber-50/50'
                              }`}
                            >
                              <span className="text-xs font-bold">{opt.label}</span>
                              <span className={`text-4xs mt-0.5 font-semibold ${isSelected ? 'text-brandCharcoal' : 'text-gray-500'}`}>
                                {opt.sub}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Formula & Total Calculation Pill */}
                      <div className="bg-amber-50/80 border border-amber-200/60 rounded-xl p-3 text-3xs text-amber-950 font-semibold flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <i className="fas fa-calculator text-amber-600"></i>
                          <span>₹{commissionRatePerKm}/KM × {dailyLimit} KM/day × {days} Days</span>
                        </div>
                        <span className="font-extrabold text-xs text-amber-900 bg-amber-200/60 px-2 py-0.5 rounded-md">
                          +₹{Math.round(currentCommission).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {/* Quick Preset Chips for One-Way */}
                      <div className="grid grid-cols-5 gap-1.5">
                        {[0, 100, 200, 300, 500].map((amt) => {
                          const isSelected = (parseFloat(agentCommission) || 0) === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setAgentCommission(amt)}
                              className={`py-1.5 px-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-400 border-amber-500 text-brandCharcoal font-extrabold shadow-sm'
                                  : 'bg-white border-gray-200 text-gray-700 hover:border-amber-300 hover:bg-amber-50/50'
                              }`}
                            >
                              ₹{amt}
                            </button>
                          );
                        })}
                      </div>

                      {/* Custom Input Field with Easy Clear & Type */}
                      <div className="relative flex items-center">
                        <span className="absolute left-3.5 text-gray-500 font-bold text-xs">₹</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={agentCommission === 0 || agentCommission === '0' ? '' : agentCommission}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAgentCommission(val === '' ? '' : Math.max(0, parseFloat(val) || 0));
                          }}
                          onFocus={() => {
                            if (agentCommission === 0 || agentCommission === '0') {
                              setAgentCommission('');
                            }
                          }}
                          onBlur={() => {
                            if (agentCommission === '' || isNaN(parseFloat(agentCommission))) {
                              setAgentCommission(0);
                            }
                          }}
                          placeholder="Enter custom commission (e.g. 250)"
                          className="w-full bg-white border border-gray-200 rounded-xl py-2.5 pl-8 pr-16 text-sm font-extrabold text-brandCharcoal outline-none focus:border-amber-400 focus:bg-white focus:ring-2 focus:ring-amber-400/20 transition-all h-11"
                        />
                        {agentCommission !== '' && agentCommission !== 0 && (
                          <button
                            type="button"
                            onClick={() => setAgentCommission(0)}
                            className="absolute right-2.5 text-3xs text-gray-400 hover:text-red-500 font-bold bg-gray-100 hover:bg-red-50 px-2 py-1 rounded-md transition-all cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <p className="text-4xs text-gray-400 font-medium flex items-center gap-1">
                    <i className="fas fa-info-circle text-amber-500 text-3xs"></i>
                    {tripType === 'Round-Trip'
                      ? 'Commission is included in the total trip fare (advance payment stays fixed at ₹4/KM).'
                      : 'Commission is added to the total trip fare.'}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
            <h2 className="text-base font-extrabold text-brandCharcoal border-b border-gray-100 pb-3 mb-5 uppercase tracking-wider">
              <i className="fas fa-user-edit text-brandBlue mr-2"></i> Passenger Details
            </h2>

            <form ref={bookingForm} noValidate={!isLoggedIn} onSubmit={handlePayNow} className="flex flex-col gap-4">
              {errorMsg && (
                <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2 shadow-2xs">
                  <i className="fas fa-exclamation-circle text-red-500 text-sm flex-shrink-0"></i>
                  <span>{errorMsg}</span>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">FULL NAME</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="Enter full name"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">EMAIL ADDRESS</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@email.com"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">CONTACT NUMBER</label>
                  <input
                    type="text"
                    value={custMobile}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustMobile(val);
                      if (val && !/^\d+$/.test(val)) {
                        setErrorMsg('Only numbers are allowed. Please remove any alphabets or special characters.');
                      } else {
                        setErrorMsg('');
                      }
                    }}
                    maxLength={10}
                    required
                    placeholder="10-digit number"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">PINCODE</label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    maxLength={6}
                    required
                    placeholder="Pincode"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">CITY</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required
                  placeholder="e.g. Pune"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue focus:bg-white transition-all"
                />
              </div>

              {/* Optional Traveler / Passenger Details Toggle & Card */}
              <div className="border-t border-gray-100 pt-4 mt-2">
                <div
                  onClick={() => {
                    const next = !showPassengerInfo;
                    setShowPassengerInfo(next);
                    if (!next) {
                      setPassengerName('');
                      setPassengerAge('');
                      setPassengerPhone('');
                    }
                  }}
                  className={`flex items-center justify-between p-3.5 sm:p-4 rounded-xl border transition-all duration-200 cursor-pointer select-none ${
                    showPassengerInfo
                      ? 'bg-blue-50/50 border-brandBlue/40 shadow-xs'
                      : 'bg-white border-gray-200 hover:border-gray-300 hover:bg-gray-50/70'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs transition-colors duration-200 ${
                        showPassengerInfo
                          ? 'bg-brandBlue text-white shadow-xs'
                          : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      <i className="fas fa-user-plus"></i>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-brandCharcoal">
                          Booking for someone else?
                        </span>
                        <span className="text-[10px] font-semibold text-gray-400">
                          (Optional)
                        </span>
                      </div>
                      <p className="text-3xs text-gray-400 mt-0.5">
                        Add passenger details so the driver can coordinate directly.
                      </p>
                    </div>
                  </div>

                  {/* Toggle Switch & Button */}
                  <div className="flex items-center gap-2.5">
                    <span className={`text-3xs font-extrabold hidden sm:inline transition-colors ${
                      showPassengerInfo ? 'text-brandBlue' : 'text-gray-400'
                    }`}>
                      {showPassengerInfo ? 'Passenger Added' : '+ Add Passenger'}
                    </span>
                    <div
                      className={`w-11 h-6 rounded-full transition-colors duration-200 ease-in-out p-0.5 relative ${
                        showPassengerInfo ? 'bg-brandBlue' : 'bg-gray-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white shadow-xs transform transition-transform duration-200 ease-in-out ${
                          showPassengerInfo ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Expanded Passenger Card */}
                {showPassengerInfo && (
                  <div className="mt-3 bg-white rounded-xl p-4 sm:p-5 border border-blue-100/90 shadow-sm flex flex-col gap-3.5 transition-all">
                    <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                      <div className="flex items-center gap-1.5 text-3xs font-extrabold text-brandCharcoal uppercase tracking-wider">
                        <i className="fas fa-id-card text-brandBlue"></i>
                        <span>Traveler / Passenger Information</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPassengerName('');
                          setPassengerAge('');
                          setPassengerPhone('');
                          setShowPassengerInfo(false);
                        }}
                        className="text-4xs font-bold text-red-500 hover:text-red-700 transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <i className="fas fa-times"></i> Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-3xs font-extrabold text-gray-500 uppercase mb-1.5">
                          PASSENGER NAME <span className="text-gray-400 font-normal lowercase">(optional)</span>
                        </label>
                        <div className="relative flex items-center">
                          <i className="fas fa-user absolute left-3.5 text-gray-400 text-xs"></i>
                          <input
                            type="text"
                            value={passengerName}
                            onChange={(e) => setPassengerName(e.target.value)}
                            placeholder="e.g. Rahul Sharma"
                            className="w-full bg-gray-50/70 border border-gray-200 rounded-xl py-2.5 pl-9 pr-3 text-xs font-semibold text-brandCharcoal outline-none focus:bg-white focus:border-brandBlue focus:ring-1 focus:ring-brandBlue/30 transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-3xs font-extrabold text-gray-500 uppercase mb-1.5">
                          AGE <span className="text-gray-400 font-normal lowercase">(optional)</span>
                        </label>
                        <div className="relative flex items-center">
                          <i className="fas fa-calendar-alt absolute left-3.5 text-gray-400 text-xs"></i>
                          <input
                            type="number"
                            min="1"
                            max="120"
                            value={passengerAge}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '' || (parseInt(val) >= 0 && parseInt(val) <= 120)) {
                                setPassengerAge(val);
                              }
                            }}
                            placeholder="e.g. 28"
                            className="w-full bg-gray-50/70 border border-gray-200 rounded-xl py-2.5 pl-9 pr-3 text-xs font-semibold text-brandCharcoal outline-none focus:bg-white focus:border-brandBlue focus:ring-1 focus:ring-brandBlue/30 transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-3xs font-extrabold text-gray-500 uppercase mb-1.5">
                          PHONE NUMBER <span className="text-gray-400 font-normal lowercase">(optional)</span>
                        </label>
                        <div className="relative flex items-center">
                          <i className="fas fa-phone-alt absolute left-3.5 text-gray-400 text-xs"></i>
                          <input
                            type="tel"
                            value={passengerPhone}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '');
                              setPassengerPhone(val);
                            }}
                            maxLength={10}
                            placeholder="10-digit mobile"
                            className="w-full bg-gray-50/70 border border-gray-200 rounded-xl py-2.5 pl-9 pr-3 text-xs font-semibold text-brandCharcoal outline-none focus:bg-white focus:border-brandBlue focus:ring-1 focus:ring-brandBlue/30 transition-all"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-4xs text-blue-900 bg-blue-50/80 rounded-lg p-2.5 border border-blue-100/80">
                      <i className="fas fa-shield-alt text-brandBlue text-xs"></i>
                      <span>
                        Your driver will receive these passenger details directly via SMS and WhatsApp for smooth pickup coordination.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* GST Toggle */}
              <div className="border-t border-gray-100 pt-4 mt-2">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeGst}
                    onChange={(e) => setIncludeGst(e.target.checked)}
                    className="w-4 h-4 text-brandBlue border-gray-300 rounded focus:ring-brandBlue focus:ring-offset-0 focus:ring-0"
                  />
                  <div>
                    <span className="text-xs font-bold text-brandCharcoal">Include GST for Business</span>
                    <p className="text-3xs text-gray-400">Claim input tax credit on your corporate ride.</p>
                  </div>
                </label>
              </div>

              {includeGst && (
                <div className="bg-gray-50 rounded-xl p-4 mt-2 border border-gray-100 flex flex-col gap-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">GST NUMBER</label>
                      <input
                        type="text"
                        value={gstNumber}
                        onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                        maxLength={15}
                        placeholder="15-digit GSTIN"
                        className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">BUSINESS NAME</label>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Registered business name"
                        className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue transition-all"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">BUSINESS ADDRESS</label>
                      <input
                        type="text"
                        value={businessAddress}
                        onChange={(e) => setBusinessAddress(e.target.value)}
                        placeholder="Official registered address"
                        className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-3xs font-extrabold text-gray-400 uppercase mb-2">BUSINESS PINCODE</label>
                      <input
                        type="text"
                        value={businessPincode}
                        onChange={(e) => setBusinessPincode(e.target.value)}
                        maxLength={6}
                        placeholder="Pincode"
                        className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-xs font-semibold text-brandCharcoal outline-none focus:border-brandBlue transition-all"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Pay Trigger */}
              <button
                type="submit"
                disabled={loading}
                className="mt-4 bg-brandBlue text-white hover:bg-blue-600 transition-all font-extrabold text-sm py-4 rounded-xl shadow-lg w-full flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <i className="fas fa-circle-notch fa-spin"></i> Processing...
                  </>
                ) : (
                  <>
                    {(!hasAdvance && (isLocalTaxi || isOneWay || tripType === 'Local-Duty' || tripType === 'Local-duty' || isRoundTrip)) ? 'CONFIRM BOOKING' : `PAY ADVANCE \u20B9${Math.round(payableNow)}`} <i className="fas fa-arrow-right"></i>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Right Side: Fare Summary details */}
        <div className="w-full lg:w-2/5 flex flex-col gap-6">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="bg-brandCharcoal text-white p-4 flex justify-between items-center">
              <div>
                <span className="text-3xs font-extrabold text-brandAmber uppercase tracking-wider">{tripType === 'Local-Duty' ? 'Hourly Rental' : tripType}</span>
                <h3 className="text-sm font-extrabold">{selectedCar.carType}</h3>
              </div>
              <div className="text-right">
                <span className="text-xs font-extrabold text-gray-400">INCL. KMS</span>
                <p className="text-sm font-black text-brandAmber">{selectedCar.packageKm} KM</p>
              </div>
            </div>

            <div className="p-6 flex flex-col gap-4">
              {/* Route Summary */}
              {(() => {
                const parsed = parseRoute(toAddress);
                if (tripType === 'Local-Duty' && parsed.isMultiStop) {
                  return (
                    <div className="flex gap-3">
                      {/* Vertical line with dots */}
                      <div className="flex flex-col items-center pt-0.5">
                        <i className="fas fa-circle-dot text-brandBlue text-xs"></i>
                        {parsed.intermediateStops.map((_, i) => (
                          <React.Fragment key={i}>
                            <div className="w-[1.5px] h-8 bg-amber-200"></div>
                            <i className="fas fa-location-dot text-amber-500 text-xs"></i>
                          </React.Fragment>
                        ))}
                        {parsed.finalDrop && (
                          <>
                            <div className="w-[1.5px] h-8 bg-rose-200"></div>
                            <i className="fas fa-location-dot text-rose-500 text-xs"></i>
                          </>
                        )}
                      </div>
                      <div className="flex-1 flex flex-col gap-4 text-2xs">
                        <div>
                          <span className="text-gray-400 uppercase tracking-wider font-extrabold">PICKUP LOCATION</span>
                          <p className="font-semibold text-brandCharcoal truncate mt-0.5">{fromAddress}</p>
                        </div>
                        {parsed.intermediateStops.map((st, i) => (
                          <div key={i}>
                            <span className="text-amber-700 uppercase tracking-wider font-extrabold">STOP {i + 1}</span>
                            <p className="font-bold text-brandCharcoal truncate mt-0.5">{st.address}</p>
                          </div>
                        ))}
                        {parsed.finalDrop && (
                          <div>
                            <span className="text-rose-600 uppercase tracking-wider font-extrabold">FINAL DROP LOCATION</span>
                            <p className="font-bold text-brandCharcoal truncate mt-0.5">{parsed.finalDrop.address}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <i className="fas fa-circle-dot text-brandBlue text-xs"></i>
                      {toAddress && toAddress.trim() !== '' && (
                        <>
                          <div className="w-[1.5px] h-10 bg-gray-100"></div>
                          <i className="fas fa-location-dot text-red-500 text-xs"></i>
                        </>
                      )}
                    </div>
                    <div className="flex-1 flex flex-col gap-5 text-2xs">
                      <div>
                        <span className="text-gray-400 uppercase tracking-wider font-extrabold">PICKUP ADDRESS</span>
                        <p className="font-semibold text-brandCharcoal truncate mt-0.5">{fromAddress}</p>
                      </div>
                      {toAddress && toAddress.trim() !== '' && (
                        <div>
                          <span className="text-gray-400 uppercase tracking-wider font-extrabold">
                            {tripType === 'Local-Duty' ? 'DROP DESTINATION' : 'DESTINATION ADDRESS'}
                          </span>
                          <p className="font-bold text-brandCharcoal truncate mt-0.5">{toAddress}</p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <hr className="border-gray-100" />

              {/* Ride Schedules */}
              <div className="flex gap-4">
                <div className="flex-1 bg-gray-50 rounded-xl p-3 text-center">
                  <span className="block text-4xs font-bold text-gray-400 uppercase tracking-wider">Pickup Date</span>
                  <span className="text-xs font-bold text-brandCharcoal block mt-1">{pickupDate}</span>
                </div>
                <div className="flex-1 bg-gray-50 rounded-xl p-3 text-center">
                  <span className="block text-4xs font-bold text-gray-400 uppercase tracking-wider">Pickup Time</span>
                  <span className="text-xs font-bold text-brandCharcoal block mt-1">{pickupTime}</span>
                </div>
              </div>

              <hr className="border-gray-100" />

              {/* Detailed Invoice Breakdown */}
              <div className="flex flex-col gap-2.5 text-xs">
                {tripType === 'Round-Trip' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Rate per KM</span>
                      <span className="font-semibold text-brandCharcoal">{"\u20B9"}{selectedCar.kmRate}/km</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Min. KM ({days} Days @ {dailyLimit} KM/d)</span>
                      <span className="font-semibold text-brandCharcoal">{"\u20B9"}{(dailyLimit * parseFloat(selectedCar.kmRate || 13) * days).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Driver Allowance</span>
                      <span className="font-semibold text-brandCharcoal">{"\u20B9"}{(driverAllowancePerDay * days).toLocaleString('en-IN')} (₹{driverAllowancePerDay}/day)</span>
                    </div>
                    {earlyMorningFee > 0 && (
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span className="flex items-center gap-1"><i className="fas fa-sun text-xs text-amber-500"></i> Early Morning Fee (1AM-6:30AM)</span>
                        <span>+ {"\u20B9"}{Math.round(earlyMorningFee)}</span>
                      </div>
                    )}
                    {userRole === 'agent' && currentCommission > 0 && (
                      <div className="flex justify-between text-amber-700 font-bold">
                        <span className="flex items-center gap-1"><i className="fas fa-coins text-xs"></i> Agent Commission</span>
                        <span>+ {"\u20B9"}{Math.round(currentCommission).toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    <hr className="border-gray-100 my-1" />
                    <div className="flex justify-between text-sm font-extrabold">
                      <span className="text-brandCharcoal">Total Estimated Fare</span>
                      <span className="text-brandCharcoal">{"\u20B9"}{Math.round(tripFare).toLocaleString('en-IN')}</span>
                    </div>
                  </>
                ) : (
                  <>
                    {isLocalTaxi && trafficSurcharge > 0 ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Standard Ride Fare</span>
                          <span className="font-semibold text-brandCharcoal">{"\u20B9"}{Math.round(baseFareOnly)}</span>
                        </div>
                        <div className="flex justify-between text-amber-700 font-bold bg-amber-50/80 p-2.5 rounded-xl border border-amber-200/60 my-1">
                          <span className="flex items-center gap-1.5 text-xs">
                            <i className="fas fa-traffic-light text-amber-500 text-xs"></i>
                            Live Traffic Surcharge (+{selectedCar.traffic_delay_min || Math.round(trafficSurcharge / parseFloat(selectedCar.extraHoursAmount || 2))} mins)
                          </span>
                          <span>+ {"\u20B9"}{Math.round(trafficSurcharge)}</span>
                        </div>
                      </>
                    ) : selectedCar?.originalBaseAmount ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Package Base Rate</span>
                          <span className="font-semibold text-brandCharcoal">{"\u20B9"}{Math.round(selectedCar.originalBaseAmount)}</span>
                        </div>
                        <div className="flex justify-between text-emerald-700 font-bold">
                          <span className="flex items-center gap-1"><i className="fas fa-check-circle text-xs text-emerald-600"></i> GST ({selectedCar.gstPercent || 5}%)</span>
                          <span>+ {"\u20B9"}{Math.round(selectedCar.gstAmount)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span className="text-gray-500">{isLocalTaxi ? 'Standard Ride Fare' : 'Base Trip Rate'}</span>
                        <span className="font-semibold text-brandCharcoal">{"\u20B9"}{Math.round(rawBaseFare)}</span>
                      </div>
                    )}
                    {userRole === 'agent' && currentCommission > 0 && (
                      <div className="flex justify-between text-amber-700 font-bold">
                        <span className="flex items-center gap-1"><i className="fas fa-coins text-xs"></i> Agent Commission</span>
                        <span>+ {"\u20B9"}{Math.round(currentCommission).toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-gray-500">Driver Allowance</span>
                      <span className="text-gray-400">Included</span>
                    </div>
                    {earlyMorningFee > 0 && (
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span className="flex items-center gap-1"><i className="fas fa-sun text-xs text-amber-500"></i> Early Morning Allowance (1AM-6AM)</span>
                        <span>+ {"\u20B9"}{Math.round(earlyMorningFee)}</span>
                      </div>
                    )}
                    {!selectedCar?.originalBaseAmount && (
                      <div className="flex justify-between">
                        <span className="text-gray-500">{isLocalTaxi ? 'GST (5%)' : 'Tolls & Taxes (One-Way)'}</span>
                        <span className="text-gray-400">Included</span>
                      </div>
                    )}
                    {isLocalTaxi && trafficSurcharge > 0 && (
                      <p className="text-4xs text-amber-800/90 font-medium bg-amber-50/50 p-2 rounded-lg border border-amber-100 mt-1">
                        <i className="fas fa-info-circle text-amber-500 mr-1"></i>
                        Includes {"\u20B9"}{Math.round(trafficSurcharge)} traffic delay surcharge directly compensating your driver for fuel & time. First 5 minutes delay are free.
                      </p>
                    )}
                    <hr className="border-gray-100 my-1" />
                    <div className="flex justify-between text-sm font-extrabold">
                      <span className="text-brandCharcoal">Total Trip Fare</span>
                      <span className="text-brandCharcoal">{"\u20B9"}{Math.round(tripFare).toLocaleString('en-IN')}</span>
                    </div>
                  </>
                )}
              </div>

              {/* Breakdown Panel */}
              <div className="bg-brandBgLight rounded-xl p-4 border border-brandAmber/20 mt-2 flex flex-col gap-2.5">
                <span className="text-3xs font-extrabold text-brandAmber uppercase tracking-wider">Advance Checkout Breakdown</span>
                {hasAdvance ? (
                  <>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">Advance Booking Fee (Online)</span>
                      <span className="font-semibold text-brandBlue">₹{Math.round(advanceAmount).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">Remaining Balance to Driver</span>
                      <span className="font-semibold text-gray-700">₹{Math.round(remainingBalance).toLocaleString('en-IN')}</span>
                    </div>
                    <hr className="border-brandAmber/20" />
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-brandBlue">Payable Now (Online)</span>
                      <span className="text-base font-black text-brandBlue">₹{Math.round(payableNow).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-3xs text-gray-500 mt-1">
                      <span>Pay to Driver on Trip End:</span>
                      <span className="font-bold text-brandCharcoal">₹{Math.round(remainingBalance).toLocaleString('en-IN')} (Cash/UPI)</span>
                    </div>
                    <div className="text-4xs text-blue-900 mt-1.5 leading-relaxed bg-blue-50 p-2.5 rounded-lg border border-blue-200/60">
                      <div className="flex items-start gap-1.5">
                        <i className="fas fa-shield-alt text-blue-600 mt-0.5"></i>
                        <div>
                          <strong>Secure Online Booking:</strong> Pay ₹{Math.round(advanceAmount).toLocaleString('en-IN')} now to lock in your driver. Pay remaining ₹{Math.round(remainingBalance).toLocaleString('en-IN')} directly to the driver at the end of the trip.
                        </div>
                      </div>
                    </div>
                  </>
                ) : (tripType === 'One-way' || tripType === 'One-Way' || tripType === 'Local-Duty' || tripType === 'Local-duty' || tripType === 'Round-Trip' || tripType === 'Round-trip') ? (
                  <>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">Advance Required</span>
                      <span className="font-semibold text-emerald-600">₹0 (Free Booking)</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">Driver Allowance & Charges</span>
                      <span className="font-semibold text-gray-500">Included in Total</span>
                    </div>
                    <hr className="border-brandAmber/20" />
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-emerald-700">Payable Now</span>
                      <span className="text-base font-black text-emerald-700">₹0</span>
                    </div>
                    <div className="flex justify-between text-3xs text-gray-500 mt-1">
                      <span>Approx. Payable to Driver at Trip End:</span>
                      <span className="font-bold text-brandCharcoal">₹{Math.round(tripFare).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="text-4xs text-emerald-800 mt-1.5 leading-relaxed bg-emerald-50 p-2.5 rounded-lg border border-emerald-200/60">
                      <div className="flex items-start gap-1.5">
                        <i className="fas fa-check-circle text-emerald-600 mt-0.5"></i>
                        <div>
                          <strong>Pay on Trip End:</strong> No advance payment required. Pay estimated ₹{Math.round(tripFare).toLocaleString('en-IN')} directly to your driver via Cash or UPI when your trip completes.
                        </div>
                      </div>
                      <div className="text-4xs text-emerald-700/80 italic mt-1.5 border-t border-emerald-200/50 pt-1">
                        * Note: The final payable amount may vary at the end of the trip based on actual KM traveled, extra hours, tolls/parking, or driver allowances.
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">Advance (25%)</span>
                      <span className="font-semibold text-brandCharcoal">{"\u20B9"}{Math.round(advanceAmount)}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">GST (5%)</span>
                      <span className="font-semibold text-brandCharcoal">{"\u20B9"}{Math.round(gstAmount)}</span>
                    </div>
                    <hr className="border-brandAmber/20" />
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-green-700">Payable Now (30%)</span>
                      <span className="text-base font-black text-green-700">{"\u20B9"}{Math.round(payableNow)}</span>
                    </div>
                    <div className="flex justify-between text-3xs text-gray-400 mt-1">
                      <span>Balance payable to Driver:</span>
                      <span className="font-bold">{"\u20B9"}{Math.round(remainingBalance)}</span>
                    </div>
                  </>
                )}
              </div>

              {(tripType === 'One-Way' || tripType === 'Round-Trip') && (
                <div className="bg-amber-50/80 rounded-xl p-3.5 border border-amber-200/60 mt-3 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-amber-900 font-bold text-3xs uppercase tracking-wide">
                    <i className="fas fa-info-circle text-amber-600"></i>
                    <span>Driver Allowance Terms & Conditions</span>
                  </div>
                  <ul className="text-4xs text-amber-950/80 font-medium space-y-1 pl-3.5 list-disc">
                    <li>Early Morning Allowance (1:00 AM – {tripType === 'Round-Trip' ? '6:30 AM' : '6:00 AM'}): ₹{Math.round(dynamicAllowanceAmt)} extra to be paid to the driver.</li>
                    <li>Late Arrival Allowance (after 11:00 PM): ₹{Math.round(dynamicAllowanceAmt)} extra to be paid to the driver.</li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal overlay sheet */}
      {showLogin && !isLoggedIn && (
        <CheckoutLogin
          initialPhone={custMobile}
          initialName={name}
          initialEmail={email}
          onDismiss={() => setShowLogin(false)}
          onCheckoutLogin={(phone) => {
            loginUser(phone, 'customer');
            setShowLogin(false);
            setResumeCheckout(true);
          }}
        />
      )}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-brandCharcoal/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-gray-100 flex flex-col gap-4 text-center">
            <div className="w-12 h-12 bg-amber-50 rounded-full flex items-center justify-center mx-auto border border-brandAmber/20">
              <i className="fas fa-credit-card text-brandAmber text-lg"></i>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-brandCharcoal">
                {!hasAdvance ? 'Confirm Booking' : 'Confirm Advance Payment'}
              </h3>
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                {!hasAdvance ? (
                  <>
                    Confirm your booking for this <strong>{selectedCar.carType}</strong> trip. No advance payment is required.
                  </>
                ) : (
                  <>
                    You are paying a secure booking deposit of <strong>{"\u20B9"}{Math.round(payableNow)}</strong> to lock this {selectedCar.carType} trip.
                  </>
                )}
              </p>
              {passengerName.trim() && (
                <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-2.5 mt-2.5 text-2xs text-brandBlue font-bold text-left flex items-center gap-2">
                  <i className="fas fa-user-check text-brandBlue text-xs flex-shrink-0"></i>
                  <span className="truncate">Traveler: {passengerName.trim()} {passengerAge.trim() ? `(${passengerAge.trim()} yrs)` : ''} {passengerPhone.trim() ? `• ${passengerPhone.trim()}` : ''}</span>
                </div>
              )}
            </div>
            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 border border-gray-200 hover:bg-gray-50 text-gray-500 text-xs font-bold py-3 rounded-xl transition-all"
              >
                Review Info
              </button>
              <button
                onClick={submitBookingAndPayment}
                className="flex-1 bg-brandBlue text-white hover:bg-blue-600 text-xs font-bold py-3 rounded-xl transition-all shadow-sm"
              >
                {!hasAdvance ? 'Confirm Booking' : 'Pay Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AppContext ? Invoice : null;
