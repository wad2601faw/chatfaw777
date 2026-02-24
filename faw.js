        /**
         * CONFIGURATION
         * Set USE_PHP_BACKEND to true if you are hosting the PHP files.
         * Set to false to use the Local Simulation for testing in Canvas.
         */
        const USE_PHP_BACKEND = true; 
        const API_URL = 'api.php';

        // Global alert function
        window.showAlert = (title, message) => {
            addMessage(`✨ ${title}\n${message}`, 'bot');
        };

        // Toast notification function
        window.showToast = (message, type = 'info', duration = 3000) => {
            const container = document.getElementById('toast-container');
            const toast = document.createElement('div');
            
            let icon = '✓';
            if (type === 'error') icon = '✕';
            if (type === 'info') icon = 'ℹ';
            if (type === 'loading') icon = '⏳';
            
            toast.className = `toast ${type}`;
            toast.innerHTML = `
                <span class="toast-icon">${icon}</span>
                <span class="toast-text">${message}</span>
            `;
            
            container.appendChild(toast);
            
            if (type !== 'loading' && duration > 0) {
                setTimeout(() => {
                    toast.style.animation = 'toastSlideIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) reverse';
                    setTimeout(() => toast.remove(), 300);
                }, duration);
            }
            
            return toast;
        }; 

        // State
        let currentRole = 'buyer'; // 'buyer' or 'seller'
        let currentRequestId = null;
        let pollingInterval = null;
        let auctionContainer = null;
        let userHabit = null;
        let isLoading = false;
        let currentSellerLocation = null; // { lat, lng, address }
        let currentContactMap = null; // Track Leaflet map instance for cleanup

        // UI Elements
        const buyerView = document.getElementById('buyer-view');
        const sellerView = document.getElementById('seller-view');
        const chatArea = document.getElementById('chat-area');
        const sellerRequestsList = document.getElementById('seller-requests');
        const userInput = document.getElementById('user-input');
        const pageTitle = document.getElementById('page-title');
        const pageSubtitle = document.getElementById('page-subtitle');
        const sendBtn = document.getElementById('send-btn');
        
        // --- UTILITY FUNCTIONS ---
        function showLoading(show = true) {
            isLoading = show;
            if (show) {
                sendBtn.classList.add('btn-loading');
                sendBtn.disabled = true;
            } else {
                sendBtn.classList.remove('btn-loading');
                sendBtn.disabled = false;
            }
        }

        function showError(message) {
            showToast(`❌ ${message}`, 'error', 3000);
            console.error(message);
        }

        // --- CORE LOGIC ---

        // 1. Send Request (Buyer)
        async function sendRequest(text) {
            if (isLoading) return;
            
            // Validate input
            if (!text || text.trim().length === 0) {
                showError('Please describe what you want to eat');
                return;
            }

            if (text.trim().length > 500) {
                showError('Description is too long (max 500 characters)');
                return;
            }

            showLoading(true);
            addMessage(text, 'user');
            const loadingToast = showToast('🔍 Searching for sellers...', 'loading', 0);
            
            if (USE_PHP_BACKEND) {
                try {
                    const formData = new FormData();
                    formData.append('action', 'create_request');
                    formData.append('description', text);
                    
                    const res = await fetch(API_URL, { 
                        method: 'POST', 
                        body: formData,
                        timeout: 10000
                    });
                    
                    if (!res.ok) throw new Error('Server error: ' + res.status);
                    
                    const data = await res.json();
                    
                    if (data.error) {
                        loadingToast.remove();
                        showError(data.error);
                    } else if (data.request_id) {
                        loadingToast.remove();
                        currentRequestId = data.request_id;
                        showToast('✅ Request sent! Sellers are bidding...', 'success', 2000);
                        addMessage("🔔 Waiting for sellers to offer their best price... ⏳", 'bot');
                        startPollingOffers();
                    } else {
                        loadingToast.remove();
                        showError('Unexpected response from server');
                    }
                } catch(e) {
                    loadingToast.remove();
                    showError('Failed to send request: ' + e.message);
                } finally {
                    showLoading(false);
                }
            } else {
                // Mock Backend: Store request in "Cloud" (LocalStorage)
                loadingToast.remove();
                currentRequestId = Date.now();
                const requests = JSON.parse(localStorage.getItem('mock_requests') || '[]');
                requests.push({ id: currentRequestId, text: text, timestamp: Date.now() });
                localStorage.setItem('mock_requests', JSON.stringify(requests));
                showToast('✅ Request sent! Sellers are bidding...', 'success', 2000);
                addMessage("🔔 Waiting for sellers to offer their best price... ⏳", 'bot');
                startPollingOffers();
                showLoading(false);
            }
        }

        
        async function renderHabits() {
            try {
                const res = await fetch(`${API_URL}?action=get_habits`);
                if (!res.ok) throw new Error("Bad response");

                const habits = await res.json();

                const box = document.getElementById('habit-box');
                const tags = document.getElementById('habit-tags');

                // No habit data → hide
                if (
                    !habits ||
                    (!habits.avg_price && !habits.last_food && !habits.total_orders)
                ) {
                    box.classList.add('hidden');
                    return;
                }

                // Show box
                box.classList.remove('hidden');
                tags.innerHTML = '';

                // 💰 Average price habit
                if (habits.avg_price) {
                    tags.innerHTML += `
                        <span class="bg-orange-500 text-white text-sm px-3 py-1 rounded-full font-bold">
                            💰 ~Rp ${Number(habits.avg_price).toLocaleString()}
                        </span>
                    `;
                }

                // 🍜 Last chosen food
                if (habits.last_food) {
                    tags.innerHTML += `
                        <span class="bg-white border border-orange-300 text-orange-700
                            text-sm px-3 py-1 rounded-full font-semibold">
                            🍜 ${habits.last_food}
                        </span>
                    `;
                }

            } catch (e) {
                console.error("Habit load failed:", e.message);
            }
        }


        // 2. Poll for Offers (Buyer)
        function startPollingOffers() {
            if (pollingInterval) clearInterval(pollingInterval);
            pollingInterval = setInterval(async () => {
                let offers = [];
                
                if (USE_PHP_BACKEND) {
                    try {
                        const res = await fetch(`${API_URL}?action=get_offers&request_id=${currentRequestId}`);
                        offers = await res.json();
                    } catch(e) {}
                } else {
                    // Mock Backend: Check LocalStorage for offers linked to this request
                    const allOffers = JSON.parse(localStorage.getItem('mock_offers') || '[]');
                    offers = allOffers.filter(o => o.requestId == currentRequestId);
                }

                if (offers.length > 0) {
                    renderAuction(offers);
                   
                }
            }, 2000); // Check every 2 seconds
        }

        async function loadUserHabit() {
            try {
                const res = await fetch(`${API_URL}?action=get_habits`);
                if (!res.ok) throw new Error("Bad response");

                const text = await res.text();
                if (!text) throw new Error("Empty response");

                userHabit = JSON.parse(text);
                console.log("Loaded habit:", userHabit);
            } catch (e) {
                console.error("Failed to load habit:", e.message);
                userHabit = null;
            }
        }


        // 3. Render Auction Cards (Buyer)
        function renderAuction(offers) {
            const avg = userHabit?.avg_price
                ? Number(userHabit.avg_price)
                : null;
            const habits = userHabit || {};
            const cheapestPrice = Math.min(...offers.map(o => Number(o.price)));
            const cheapestBias =
                userHabit && userHabit.total_orders
                    ? userHabit.cheapest_count / userHabit.total_orders
                    : 1; // default = cheapest lover

            function isLikely(price) {
                if (!avg) return false;
                return Math.abs(price - avg) <= avg * 0.2;
            }

                // Smart sorting
                offers.sort((a, b) => {
                    if (!habits.avg_price) {
                        return a.price - b.price;
                    }

                    return Math.abs(a.price - habits.avg_price)
                        - Math.abs(b.price - habits.avg_price);
                });

            const cheapest = Math.min(...offers.map(o => parseInt(o.price)));

            // Create auction container ONCE
            if (!auctionContainer) {
                auctionContainer = document.createElement('div');
                auctionContainer.className = 'bot-msg message-bubble w-full';
                auctionContainer.innerHTML = `
                    <div class="font-bold text-orange-600 mb-2">
                        🔥 LIVE OFFERS
                    </div>
                    <div id="auction-list" class="flex flex-col gap-2"></div>
                `;
                chatArea.appendChild(auctionContainer);
            }

            const list = auctionContainer.querySelector('#auction-list');
            list.innerHTML = ''; // 🔥 CLEAR OLD OFFERS

            offers.forEach((offer, index) => {
                const likely = isLikely(parseInt(offer.price));
                const price = Number(offer.price);
                const isBest = price === cheapestPrice;

                // 🎯 POINT SYSTEM (HABIT-BASED)
                let points = 1;

                if (cheapestBias > 0.6) {
                    // Buyer usually chooses cheapest
                    if (price === cheapestPrice) {
                        points = 10;
                    } else {
                        points = 1;
                    }
                } else {
                    // Buyer flexible
                    if (index === 0) points = 5;
                    else if (index === 1) points = 3;
                    else if (index === 2) points = 2;
                }

                const badgeColor =
                    points >= 8
                        ? 'text-green-600 bg-green-50'
                        : 'text-orange-600 bg-orange-50';

                const card = document.createElement('div');
                card.className = `
                    auction-card p-3 rounded-xl
                    ${isBest ? 'border-2 border-green-500 bg-green-50' : ''}
                    ${likely ? 'border-2 border-orange-500 bg-orange-100' : ''}
                `;

                card.innerHTML = `
                <div class="flex gap-3 w-full items-start">
                    ${offer.image_path ? `<img src="${offer.image_path}" alt="${offer.food_name}" class="w-20 h-20 object-cover rounded-lg border border-gray-300 flex-shrink-0">` : ''}
                    <div class="flex-1">
                        <div class="text-[10px] text-gray-500 font-bold uppercase">
                        ${offer.seller_name}
                        </div>

                        ${offer.seller_address ? `<div class="text-[9px] text-blue-600 flex items-center gap-1 mb-1">
                            <i class="fas fa-map-marker-alt"></i>
                            ${offer.seller_address.substring(0, 40)}${offer.seller_address.length > 40 ? '...' : ''}
                        </div>` : ''}

                        <div class="font-bold text-gray-800 flex items-center gap-2">
                        ${offer.food_name}
                        ${isBest ? '<span class="text-green-600 text-xs font-bold">🏆 BEST PRICE</span>' : ''}
                        ${likely ? '<span class="text-orange-600 text-xs font-bold">⭐ RECOMMENDED</span>' : ''}
                        </div>

                        <div class="text-[10px] ${badgeColor} inline-block px-1 rounded font-bold mt-1">
                        ⭐ Score: ${points} pts
                        ${points >= 8 ? '🔥 BEST MATCH' : ''}
                        </div>
                    </div>

                    <div class="text-right flex flex-col justify-between h-full">
                        <div class="text-lg font-bold text-orange-600">
                        Rp ${parseInt(offer.price).toLocaleString()}
                        </div>

                        <button
                        onclick="openContact(
                            '${offer.seller_name}',
                            '${offer.food_name}',
                            '${offer.price}',
                            '${offer.contact}',
                            ${isBest},
                            '${offer.image_path || ''}',
                            ${offer.seller_lat || 0},
                            ${offer.seller_lng || 0},
                            '${offer.seller_address || ''}'
                        )"
                        class="bg-orange-500 text-white text-xs px-3 py-1.5 rounded-lg font-bold hover:bg-orange-600 whitespace-nowrap"
                        >
                        Contact
                        </button>
                    </div>
                </div>
                `;


                list.appendChild(card);
            });

            chatArea.scrollTop = chatArea.scrollHeight;
        }


        // 4. Load Requests (Seller)
        async function loadSellerRequests() {
            let requests = [];
            if (USE_PHP_BACKEND) {
                try {
                    showLoading(true);
                    const res = await fetch(`${API_URL}?action=get_requests`);
                    if (!res.ok) throw new Error('Failed to load requests');
                    requests = await res.json();
                } catch(e) {
                    showError('Failed to load requests: ' + e.message);
                } finally {
                    showLoading(false);
                }
            } else {
                requests = JSON.parse(localStorage.getItem('mock_requests') || '[]');
            }

            sellerRequestsList.innerHTML = '';
            if (requests.length === 0) {
                sellerRequestsList.innerHTML = '<div class="text-center text-gray-400 mt-12"><i class="fas fa-inbox text-3xl mb-2 opacity-50"></i><p>No active orders yet...</p></div>';
                return;
            }

            requests.forEach(req => {
                const card = document.createElement('div');
                card.className = 'bg-gradient-to-br from-white to-red-50 p-5 rounded-lg shadow-md border-2 border-red-200 hover:shadow-lg transition';
                
                // Safely get request details
                const requestText = req.description || req.text || 'Unknown request';
                const requestTime = req.created_at ? new Date(req.created_at).toLocaleTimeString() : 'Unknown time';
                
                card.innerHTML = `
                    <div class="flex justify-between items-start mb-4">
                        <div class="flex-1">
                            <span class="bg-red-100 text-red-700 text-[10px] font-bold px-3 py-1 rounded-full">🔔 NEW ORDER</span>
                            <p class="font-bold text-gray-800 text-lg mt-2">"${requestText}"</p>
                        </div>
                        <div class="text-xs text-gray-500 whitespace-nowrap ml-3">${requestTime}</div>
                    </div>
                    
                    <!-- Offer Form -->
                    <div class="bg-white p-4 rounded-lg border border-red-100 text-sm space-y-3">
                        <div>
                            <label class="text-xs font-bold text-gray-600 mb-1 block">Food Name *</label>
                            <input type="text" id="offer-name-${req.id}" placeholder="e.g., Creamy Seafood Pasta" class="form-input w-full">
                        </div>
                        
                        <div>
                            <label class="text-xs font-bold text-gray-600 mb-2 block">Food Image *</label>
                            <label for="offer-image-${req.id}" class="relative flex items-center justify-center w-full h-40 border-2 border-dashed border-red-300 rounded-lg cursor-pointer bg-gradient-to-br from-red-50 to-orange-50 hover:from-red-100 hover:to-orange-100 transition group">
                                <div class="text-center pointer-events-none">
                                    <i class="fas fa-cloud-upload-alt text-4xl text-red-400 group-hover:text-red-500 transition mb-2 block"></i>
                                    <p class="text-sm font-semibold text-red-500">Click to upload image</p>
                                    <p class="text-xs text-gray-500 mt-1">JPG, PNG, GIF or WebP (max 5MB)</p>
                                </div>
                                <input type="file" id="offer-image-${req.id}" accept="image/*" class="hidden" onchange="previewImage(event, ${req.id})">
                            </label>
                            <div class="relative mt-3">
                                <img id="preview-${req.id}" class="hidden w-full h-40 object-cover rounded-lg border-2 border-green-300 shadow-lg" src="" alt="Food preview">
                                <button type="button" onclick="clearImage(event, ${req.id})" class="hidden absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-2 rounded-full transition" id="clear-btn-${req.id}">
                                    <i class="fas fa-times text-sm"></i>
                                </button>
                            </div>
                        </div>
                        
                        <div>
                            <label class="text-xs font-bold text-gray-600 mb-1 block">Your Shop Name *</label>
                            <input type="text" id="offer-seller-${req.id}" placeholder="e.g., The Spice Kitchen" class="form-input w-full">
                        </div>
                        
                        <div>
                            <label class="text-xs font-bold text-gray-600 mb-2 block">📍 Shop Location *</label>
                            <button type="button" onclick="openLocationPicker(${req.id})" class="w-full border-2 border-dashed border-blue-300 rounded-lg px-4 py-3 text-blue-600 font-semibold hover:bg-blue-50 transition">
                                <i class="fas fa-map-marker-alt mr-2"></i>
                                <span id="location-text-${req.id}">Click to select location on map</span>
                            </button>
                            <input type="hidden" id="offer-lat-${req.id}">
                            <input type="hidden" id="offer-lng-${req.id}">
                            <input type="hidden" id="offer-address-${req.id}">
                        </div>
                        
                        <div class="grid grid-cols-2 gap-3">
                            <div>
                                <label class="text-xs font-bold text-gray-600 mb-1 block">Price (Rp) *</label>
                                <input type="number" id="offer-price-${req.id}" placeholder="25000" min="1" class="form-input w-full">
                            </div>
                            <div>
                                <label class="text-xs font-bold text-gray-600 mb-1 block">WhatsApp *</label>
                                <input type="text" id="offer-contact-${req.id}" placeholder="628xx..." class="form-input w-full">
                            </div>
                        </div>
                        
                        <button onclick="submitOffer(${req.id})" class="w-full bg-gradient-to-r from-red-600 to-red-500 text-white font-bold py-2.5 rounded-lg hover:shadow-lg transition transform hover:scale-105 flex items-center justify-center gap-2">
                            <i class="fas fa-paper-plane"></i>
                            Submit Offer
                        </button>
                    </div>
                `;
                sellerRequestsList.appendChild(card);
            });
        }

        // 5. Submit Offer (Seller)
        function previewImage(event, reqId) {
            const file = event.target.files[0];
            if (file) {
                const maxSize = 5 * 1024 * 1024; // 5MB
                if (file.size > maxSize) {
                    showToast('❌ Image too large (max 5MB)', 'error', 3000);
                    event.target.value = '';
                    return;
                }

                if (!file.type.startsWith('image/')) {
                    showToast('❌ Please select a valid image file', 'error', 3000);
                    event.target.value = '';
                    return;
                }

                const reader = new FileReader();
                reader.onload = (e) => {
                    const preview = document.getElementById(`preview-${reqId}`);
                    const uploadLabel = event.target.closest('label');
                    const clearBtn = document.getElementById(`clear-btn-${reqId}`);
                    
                    preview.src = e.target.result;
                    preview.classList.remove('hidden');
                    clearBtn.classList.remove('hidden');
                    uploadLabel.classList.add('hidden');
                };
                reader.readAsDataURL(file);
            }
        }

        function clearImage(event, reqId) {
            event.preventDefault();
            event.stopPropagation();
            
            const fileInput = document.getElementById(`offer-image-${reqId}`);
            const preview = document.getElementById(`preview-${reqId}`);
            const clearBtn = document.getElementById(`clear-btn-${reqId}`);
            const uploadLabel = fileInput.closest('div').querySelector('label[for="offer-image-' + reqId + '"]');
            
            fileInput.value = '';
            preview.classList.add('hidden');
            clearBtn.classList.add('hidden');
            uploadLabel.classList.remove('hidden');
        }

        // Location Picker with Leaflet Maps (Free & Open Source)
        let currentLocationReqId = null;

        function openLocationPicker(reqId) {
            currentLocationReqId = reqId;
            
            // Create modal for location picker
            const modal = document.createElement('div');
            modal.className = 'fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4';
            modal.id = 'location-modal';
            
            modal.innerHTML = `
                <div class="bg-white rounded-2xl max-w-2xl w-full h-96 flex flex-col shadow-2xl overflow-hidden">
                    <div class="bg-gradient-to-r from-blue-500 to-blue-600 px-6 py-4 text-white flex items-center justify-between">
                        <h2 class="text-xl font-bold">📍 Select Your Shop Location</h2>
                        <button onclick="closeLocationPicker()" class="text-white hover:bg-white/20 p-2 rounded-lg transition">
                            <i class="fas fa-times text-lg"></i>
                        </button>
                    </div>
                    <div id="location-map" class="flex-1" style="height: 300px; border-radius: 0;"></div>
                    <div class="bg-gray-100 px-6 py-3 border-t flex gap-3">
                        <input type="text" id="location-search" placeholder="Search location..." class="flex-1 px-3 py-2 rounded-lg border border-gray-300 focus:border-blue-500 outline-none">
                        <button onclick="confirmLocation()" class="bg-blue-500 hover:bg-blue-600 text-white px-6 py-2 rounded-lg font-bold transition">
                            Confirm
                        </button>
                    </div>
                </div>
            `;
            
            document.body.appendChild(modal);
            
            // Initialize Leaflet Map
            setTimeout(() => {
                initLocationMap(reqId);
            }, 100);
        }

        function initLocationMap(reqId) {
            const mapDiv = document.getElementById('location-map');
            
            // Default location (Jakarta, Indonesia)
            const defaultLocation = { lat: -6.2088, lng: 106.8456 };
            
            // Create Leaflet map
            let leafletMap = L.map(mapDiv).setView([defaultLocation.lat, defaultLocation.lng], 15);
            
            // Add OpenStreetMap tiles (free)
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© OpenStreetMap contributors',
                maxZoom: 19
            }).addTo(leafletMap);
            
            // Add draggable marker with popup showing address
            let marker = L.marker([defaultLocation.lat, defaultLocation.lng], {
                draggable: true,
                icon: L.icon({
                    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
                    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
                    iconSize: [25, 41],
                    iconAnchor: [12, 41],
                    shadowSize: [41, 41],
                    shadowAnchor: [12, 41]
                })
            }).addTo(leafletMap);
            
            // Function to reverse geocode and update marker popup
            async function updateMarkerInfo(lat, lng) {
                try {
                    const response = await fetch(
                        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
                    );
                    const data = await response.json();
                    
                    // Extract readable address from components
                    const addr = data.address || {};
                    const district = addr.district || addr.city || addr.town || addr.county || '';
                    const subdistrict = addr.suburb || addr.neighbourhood || '';
                    const road = addr.road || '';
                    
                    let displayName = '';
                    if (district) displayName += district;
                    if (subdistrict && subdistrict !== district) displayName += (displayName ? ', ' : '') + subdistrict;
                    if (road) displayName += (displayName ? ', ' : '') + road;
                    
                    displayName = displayName || data.display_name || 'Unknown location';
                    
                    currentSellerLocation = {
                        lat: lat,
                        lng: lng,
                        address: displayName
                    };
                    
                    // Update marker popup
                    marker.bindPopup(`<div class="font-bold text-sm">${displayName}</div><div class="text-xs text-gray-600">Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}</div>`).openPopup();
                    
                    console.log('📍 Location updated:', displayName);
                } catch (err) {
                    console.error('Geocoding error:', err);
                    currentSellerLocation = { lat: lat, lng: lng, address: `Location (${lat.toFixed(4)}, ${lng.toFixed(4)})` };
                }
            }
            
            // Update location when marker is dragged
            marker.on('dragend', () => {
                const pos = marker.getLatLng();
                updateMarkerInfo(pos.lat, pos.lng);
            });
            
            // Click on map to place marker
            leafletMap.on('click', (e) => {
                marker.setLatLng(e.latlng);
                updateMarkerInfo(e.latlng.lat, e.latlng.lng);
            });
            
            // Add search functionality with Nominatim
            const searchInput = document.getElementById('location-search');
            let searchResultsDisplay = null;
            
            if (searchInput) {
                // Create results container
                const resultsContainer = document.createElement('div');
                resultsContainer.id = 'search-results';
                resultsContainer.className = 'absolute top-12 left-0 right-0 bg-white border border-gray-300 rounded-lg shadow-lg max-h-40 overflow-y-auto z-10 hidden';
                searchInput.parentElement.style.position = 'relative';
                searchInput.parentElement.appendChild(resultsContainer);
                
                searchInput.addEventListener('input', async (e) => {
                    const query = e.target.value.trim();
                    const resultsDiv = document.getElementById('search-results');
                    
                    if (!query || query.length < 3) {
                        resultsDiv.classList.add('hidden');
                        return;
                    }
                    
                    try {
                        // Search for location
                        const response = await fetch(
                            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=id`
                        );
                        const results = await response.json();
                        
                        if (results.length > 0) {
                            resultsDiv.innerHTML = '';
                            
                            results.forEach((result, index) => {
                                const resultItem = document.createElement('div');
                                resultItem.className = 'px-4 py-2 border-b hover:bg-blue-50 cursor-pointer text-sm';
                                resultItem.innerHTML = `
                                    <div class="font-semibold">${result.name}</div>
                                    <div class="text-xs text-gray-600">${result.display_name.substring(0, 60)}...</div>
                                `;
                                
                                resultItem.addEventListener('click', () => {
                                    const lat = parseFloat(result.lat);
                                    const lng = parseFloat(result.lon);
                                    
                                    leafletMap.setView([lat, lng], 14);
                                    marker.setLatLng([lat, lng]);
                                    
                                    updateMarkerInfo(lat, lng);
                                    
                                    searchInput.value = result.display_name.split(',')[0];
                                    resultsDiv.classList.add('hidden');
                                    
                                    console.log('✅ Selected:', result.display_name);
                                });
                                
                                resultsDiv.appendChild(resultItem);
                            });
                            
                            resultsDiv.classList.remove('hidden');
                        } else {
                            resultsDiv.classList.add('hidden');
                        }
                    } catch (err) {
                        console.error('Search error:', err);
                    }
                });
                
                // Hide results when clicking outside
                document.addEventListener('click', (e) => {
                    if (!searchInput.parentElement.contains(e.target)) {
                        resultsDiv.classList.add('hidden');
                    }
                });
            }
            
            // Initialize with default location
            updateMarkerInfo(defaultLocation.lat, defaultLocation.lng);
            
            // Store map reference
            window.currentLeafletMap = leafletMap;
            window.currentMarker = marker;
        }

        function confirmLocation() {
            if (!currentSellerLocation || !currentSellerLocation.lat) {
                showToast('❌ Please select a location on the map', 'error', 3000);
                return;
            }

            const reqId = currentLocationReqId;
            const address = currentSellerLocation.address || `${currentSellerLocation.lat.toFixed(4)}, ${currentSellerLocation.lng.toFixed(4)}`;
            
            document.getElementById(`offer-lat-${reqId}`).value = currentSellerLocation.lat;
            document.getElementById(`offer-lng-${reqId}`).value = currentSellerLocation.lng;
            document.getElementById(`offer-address-${reqId}`).value = address;
            document.getElementById(`location-text-${reqId}`).textContent = address;
            
            closeLocationPicker();
            showToast('✅ Location saved!', 'success', 2000);
        }

        function closeLocationPicker() {
            const modal = document.getElementById('location-modal');
            if (modal) modal.remove();
            // Cleanup map
            if (window.currentLeafletMap) {
                window.currentLeafletMap.remove();
                window.currentLeafletMap = null;
            }
        }

        async function submitOffer(reqId) {
            const foodName = document.getElementById(`offer-name-${reqId}`).value.trim();
            const price = document.getElementById(`offer-price-${reqId}`).value.trim();
            const contact = document.getElementById(`offer-contact-${reqId}`).value.trim();
            const sellerName = document.getElementById(`offer-seller-${reqId}`).value.trim();
            const imageInput = document.getElementById(`offer-image-${reqId}`);

            // Comprehensive Validation
            if (!imageInput.files || !imageInput.files[0]) {
                showToast("❌ Please upload a food image", 'error', 3000);
                return;
            }
            if (!sellerName) {
                showToast("❌ Please enter your shop name", 'error', 3000);
                return;
            }
            if (sellerName.length < 2) {
                showToast("❌ Shop name is too short (min 2 characters)", 'error', 3000);
                return;
            }
            if (!foodName) {
                showToast("❌ Please enter the dish name", 'error', 3000);
                return;
            }
            if (foodName.length < 2) {
                showToast("❌ Dish name is too short (min 2 characters)", 'error', 3000);
                return;
            }
            if (!price) {
                showToast("❌ Please enter the price", 'error', 3000);
                return;
            }
            const priceNum = parseInt(price);
            if (isNaN(priceNum) || priceNum <= 0) {
                showToast("❌ Price must be a valid positive number", 'error', 3000);
                return;
            }
            if (priceNum > 10000000) {
                showToast("❌ Price seems too high (max Rp 10,000,000)", 'error', 3000);
                return;
            }
            if (!contact) {
                showToast("❌ Please enter WhatsApp contact", 'error', 3000);
                return;
            }
            if (contact.length < 7) {
                showToast("❌ Contact number seems invalid", 'error', 3000);
                return;
            }

            // Validate location
            const lat = document.getElementById(`offer-lat-${reqId}`).value;
            const lng = document.getElementById(`offer-lng-${reqId}`).value;
            const address = document.getElementById(`offer-address-${reqId}`).value;
            
            if (!lat || !lng || !address) {
                showToast("❌ Please select your shop location on the map", 'error', 3000);
                return;
            }

            // Do NOT save seller name (fresh each time)

            const offerData = {
                request_id: reqId,
                seller_name: sellerName,
                food_name: foodName,
                price: priceNum,
                contact: contact,
                seller_lat: lat,
                seller_lng: lng,
                seller_address: address
            };

            if (USE_PHP_BACKEND) {
                try {
                    showLoading(true);
                    const formData = new FormData();
                    formData.append('action', 'add_offer');
                    for (const key in offerData) {
                        formData.append(key, offerData[key]);
                    }
                    formData.append('image', imageInput.files[0]);
                    const res = await fetch(API_URL, { method: 'POST', body: formData });
                    const responseText = await res.text();
                    
                    console.log('API Response:', responseText);
                    
                    // Check if response is HTML (error page) instead of JSON
                    if (responseText.startsWith('<')) {
                        console.error('Server returned HTML error:', responseText);
                        showToast("❌ Server error. Check console for details.", 'error', 3000);
                        return;
                    }
                    
                    try {
                        const data = JSON.parse(responseText);
                        if (data.error) {
                            showToast("❌ " + data.error, 'error', 3000);
                        } else {
                            showToast("✅ Offer sent to customer!", 'success', 3000);
                            document.getElementById(`offer-image-${reqId}`).value = '';
                            document.getElementById(`offer-name-${reqId}`).value = '';
                            document.getElementById(`offer-price-${reqId}`).value = '';
                            document.getElementById(`offer-contact-${reqId}`).value = '';
                            document.getElementById(`location-text-${reqId}`).textContent = 'Select location';
                            loadSellerRequests();
                        }
                    } catch(jsonErr) {
                        console.error('JSON parse error:', jsonErr, 'Response:', responseText);
                        showToast("❌ Invalid server response: " + responseText.substring(0, 100), 'error', 3000);
                    }
                } catch(e) {
                    showToast("❌ Failed to send offer: " + e.message, 'error', 3000);
                    console.error(e);
                } finally {
                    showLoading(false);
                }
            } else {
                const reader = new FileReader();
                reader.onload = () => {
                    const offers = JSON.parse(localStorage.getItem('mock_offers') || '[]');
                    offers.push({ ...offerData, id: Date.now(), image: reader.result });
                    localStorage.setItem('mock_offers', JSON.stringify(offers));
                    showToast("✅ Offer sent to customer!", 'success', 3000);
                    loadSellerRequests();
                };
                reader.readAsDataURL(imageInput.files[0]);
            }
        }


        // --- UTILS ---

        function addMessage(text, type) {
            const div = document.createElement('div');
            div.className = `${type === 'user' ? 'user-msg' : 'bot-msg'} message-bubble`;
            div.innerText = text;
            chatArea.appendChild(div);
            chatArea.scrollTop = chatArea.scrollHeight;
        }

        fetch(`${API_URL}?action=get_habits`)
            .then(res => res.json())
            .then(habits => {
                const container = document.getElementById('habit-summary');
                if (!container) return;

                container.innerHTML = `
                    <div class="text-orange-500 font-bold mb-2">YOUR HABITS</div>
                    <div class="flex gap-2 flex-wrap">
                        <span class="px-3 py-1 bg-orange-100 text-orange-700 rounded-full text-sm">
                            💰 ~Rp ${Math.round(habits.avg_price).toLocaleString()}
                        </span>
                        <span class="px-3 py-1 bg-orange-100 text-orange-700 rounded-full text-sm">
                            🍽 ${habits.last_food}
                        </span>
                    </div>
                `;
            });
    

            function saveUserHabit(food, price, isCheapest) {
                const fd = new FormData();
                fd.append('action', 'save_habit');
                fd.append('food_name', food);
                fd.append('price', price);
                fd.append('is_cheapest', isCheapest);

                fetch(API_URL, { method: 'POST', body: fd });
            }


        // Modal Logic
        const modal = document.getElementById('contact-modal');
        window.openContact = (seller, food, price, contact, isCheapest, imagePath, sellerLat, sellerLng, sellerAddress) => {
            saveUserHabit(food, price, isCheapest ? 1 : 0);
            setTimeout(() => {
                loadUserHabit();
                renderHabits();
            }, 300);

            // Normalize phone number
            contact = contact.replace(/\D/g, '');

            if (contact.startsWith('0')) {
                contact = '62' + contact.slice(1);
            }

            document.getElementById('modal-seller-name').innerText = seller;
            document.getElementById('modal-food-name').innerText = food;
            
            // Format price with better styling
            const priceElement = document.getElementById('modal-price');
            const priceNum = parseInt(price);
            priceElement.innerText = "Rp " + priceNum.toLocaleString();
            
            // Add animated price update effect
            priceElement.style.animation = 'none';
            setTimeout(() => {
                priceElement.style.animation = 'pulse 0.6s ease-out';
            }, 10);
            
            // Display food image
            const foodImage = document.getElementById('modal-food-image');
            console.log('🖼️ Image Path received:', imagePath);
            console.log('📍 Full image element:', foodImage);
            
            if (imagePath && imagePath.trim() !== '') {
                foodImage.src = imagePath;
                foodImage.style.display = 'block';
                foodImage.onerror = () => {
                    console.error('❌ Image failed to load from:', imagePath);
                    foodImage.style.display = 'none';
                };
                foodImage.onload = () => {
                    console.log('✅ Image loaded successfully from:', imagePath);
                };
            } else {
                console.warn('⚠️ No image path provided');
                foodImage.style.display = 'none';
            }
            
            // Display location with Leaflet Map (Free & Open Source)
            const locationSection = document.getElementById('location-section');
            const locationAddressDiv = document.getElementById('modal-location-address');
            
            if (sellerLat && sellerLng && sellerAddress) {
                locationSection.classList.remove('hidden');
                locationAddressDiv.textContent = sellerAddress;
                
                // Initialize map with delay to ensure DOM is ready
                setTimeout(() => {
                    const mapContainer = document.getElementById('modal-location-map');
                    if (mapContainer && window.L) {
                        // Destroy old map if exists
                        if (currentContactMap) {
                            currentContactMap.remove();
                            currentContactMap = null;
                        }
                        
                        // Clear container
                        mapContainer.innerHTML = '';
                        
                        const sellerLocation = { 
                            lat: parseFloat(sellerLat), 
                            lng: parseFloat(sellerLng) 
                        };
                        
                        // Create Leaflet map and store reference
                        currentContactMap = L.map(mapContainer).setView([sellerLocation.lat, sellerLocation.lng], 16);
                        
                        // Add OpenStreetMap tiles
                        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                            attribution: '© OpenStreetMap',
                            maxZoom: 19
                        }).addTo(currentContactMap);
                        
                        // Add marker for seller location
                        const sellerMarker = L.marker([sellerLocation.lat, sellerLocation.lng], {
                            icon: L.icon({
                                iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
                                shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
                                iconSize: [25, 41],
                                iconAnchor: [12, 41],
                                shadowSize: [41, 41],
                                shadowAnchor: [12, 41]
                            })
                        }).addTo(currentContactMap)
                        .bindPopup(`<div class="font-bold text-sm">${seller}</div><div class="text-xs text-gray-600">${sellerAddress}</div>`)
                        .openPopup();
                    }
                }, 150);
            } else {
                locationSection.classList.add('hidden');
            }

            const msg =
                `Hi ${seller}, I want to order ${food} for Rp ${price}. Is it available?`;

            const waLink =
                `https://wa.me/${contact}?text=${encodeURIComponent(msg)}`;

            const btn = document.getElementById('whatsapp-link');
            btn.href = waLink;
            btn.target = '_blank';

            modal.classList.remove('hidden');
            
            // Trigger animations for elements
            setTimeout(() => {
                const elements = modal.querySelectorAll('.px-6 > div, .px-6 > .grid, .px-6 > .bg-');
                elements.forEach((el, i) => {
                    el.style.animation = 'none';
                    setTimeout(() => {
                        el.style.animation = `fadeIn 0.5s ease-out ${i * 0.1}s backwards`;
                    }, 10);
                });
            }, 50);
            };
        window.closeModal = () => {
            // Cleanup Leaflet map before closing modal
            if (currentContactMap) {
                currentContactMap.remove();
                currentContactMap = null;
            }
            modal.classList.add('hidden');
        };
        window.onclick = (e) => { if (e.target == modal) closeModal(); }

        // Role Switching
        window.setRole = (role) => {
            currentRole = role;
            
            // Update UI
            const buyerBtn = document.getElementById('role-buyer');
            const sellerBtn = document.getElementById('role-seller');
            
            if (role === 'buyer') {
                buyerView.classList.remove('hidden');
                sellerView.classList.add('hidden');
                buyerBtn.classList.add('bg-white', 'text-orange-600');
                buyerBtn.classList.remove('bg-white/20', 'text-white');
                sellerBtn.classList.remove('bg-white', 'text-orange-600');
                sellerBtn.classList.add('bg-white/20', 'text-white');
                
                pageTitle.textContent = '🍽️ Place Your Order';
                pageSubtitle.textContent = 'Find your favorite food at the best price';
            } else {
                buyerView.classList.add('hidden');
                sellerView.classList.remove('hidden');
                sellerBtn.classList.add('bg-white', 'text-orange-600');
                sellerBtn.classList.remove('bg-white/20', 'text-white');
                buyerBtn.classList.remove('bg-white', 'text-orange-600');
                buyerBtn.classList.add('bg-white/20', 'text-white');
                
                pageTitle.textContent = '🏪 Incoming Customer Requests';
                pageSubtitle.textContent = 'Submit your best offers to win these orders';
                
                loadSellerRequests();
            }
        };

        // Init
        loadUserHabit();

        document.getElementById('send-btn').onclick = () => {
            const val = userInput.value.trim();
            if(val) {
                sendRequest(val);
                userInput.value = '';
                userInput.focus();
            } else {
                showError('Please type something');
            }
        }
        
        userInput.onkeypress = (e) => { 
            if(e.key === 'Enter' && !isLoading) {
                const val = userInput.value.trim();
                if(val) {
                    sendRequest(val);
                    userInput.value = '';
                }
            }
        }
        
        userInput.addEventListener('input', () => {
            if (userInput.value.trim().length > 0) {
                document.getElementById('send-btn').disabled = false;
            }
        });
        
        addMessage("👋 Welcome! Type what you want to eat, and sellers will bid for your order.", "bot");
