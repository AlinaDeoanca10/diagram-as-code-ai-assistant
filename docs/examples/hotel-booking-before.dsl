workspace "Hotel Booking System" {
    model {
        guest = person "Guest"
        hotel = softwareSystem "Hotel Booking System" {
            website = container "Booking Website"
            api = container "Booking API" {
                reservation = component "Reservation Controller"
                room = component "Room Service"
                payment = component "Payment Client"
            }
            database = container "Hotel Database"
            stripe = container "Stripe" "Payment provider"
        }

        guest -> website "Reserves rooms"
        website -> api "Calls the booking API"
        reservation -> room "Checks room availability"
        room -> database "Stores room data"
        payment -> stripe "Processes payments"

        deploymentEnvironment "Production" {
            deploymentNode "Vercel" {
                containerInstance website
            }
            deploymentNode "AWS EC2" {
                containerInstance api
            }
            deploymentNode "Amazon RDS" {
                containerInstance database
            }
        }
    }
    views {
        systemContext hotel "SystemContext" {
            include *
        }
        container hotel "Containers" {
            include *
        }
        component api "BookingAPIComponents" {
            include *
        }
        deployment hotel "Production" "Deployment" {
            include *
        }
    }
}
