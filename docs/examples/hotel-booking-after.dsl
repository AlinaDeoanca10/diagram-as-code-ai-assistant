workspace "Hotel Booking System" {
    model {
        guest = person "Guest"
        hotel = softwareSystem "Hotel Booking System" {
            website = container "Booking Website"
            api = container "Booking API" {
                reservation = component "Reservation Controller"
                room = component "Room Service"
                payment = component "Payment Client"
                notification = component "Notification Service"
            }
            database = container "Hotel Database"
        }
        stripe = softwareSystem "Stripe" "Payment provider" {
            tags "External"
        }
        sendgrid = softwareSystem "SendGrid" "Email delivery provider" {
            tags "External"
        }

        guest -> website "Reserves rooms"
        website -> api "Calls the booking API"
        reservation -> room "Checks room availability"
        reservation -> payment "Requests payment"
        room -> database "Stores room data"
        payment -> stripe "Processes payments"
        notification -> sendgrid "Sends booking confirmation emails" "HTTPS"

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
